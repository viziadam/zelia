import bcrypt from 'bcryptjs';
import { prisma } from './db';
import { writeAudit } from './audit';
import { sha256Hex } from './crypto';
import { decryptSecret } from './crypto';
import { verifyTotp } from './totp';
import type { AdminRole } from '@/domain/admin-permissions';

export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

export type LoginResult =
  | {
      ok: true;
      admin: {
        id: string;
        email: string;
        name: string;
        role: AdminRole;
        locale: 'hu' | 'en';
        mfa: 'ok' | 'setup';
      };
    }
  | { ok: false; reason: 'invalid' | 'locked' };

// Used to keep response time similar when the account does not exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

/**
 * Verifies email + password (+ TOTP or recovery code once 2FA is enrolled).
 * Accounts without 2FA still get a session, but flagged `mfa: 'setup'`: it only opens the enrolment page.
 */
export async function verifyAdminLogin(
  input: { email: string; password: string; code?: string },
  ip?: string | null,
  now = new Date(),
): Promise<LoginResult> {
  const email = input.email.trim().toLowerCase();
  const admin = await prisma.adminUser.findUnique({ where: { email } });

  if (!admin || !admin.active) {
    await bcrypt.compare(input.password, DUMMY_HASH);
    await writeAudit({
      action: 'admin.login.failed',
      entityType: 'AdminUser',
      after: { email, reason: 'unknown' },
      ip,
    });
    return { ok: false, reason: 'invalid' };
  }
  if (admin.lockedUntil && admin.lockedUntil > now) {
    await writeAudit({
      adminUserId: admin.id,
      action: 'admin.login.locked',
      entityType: 'AdminUser',
      entityId: admin.id,
      ip,
    });
    return { ok: false, reason: 'locked' };
  }

  const fail = async (reason: string): Promise<LoginResult> => {
    const failed = admin.failedLogins + 1;
    const lock = failed >= MAX_FAILED_LOGINS;
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: {
        failedLogins: lock ? 0 : failed,
        lockedUntil: lock ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : null,
      },
    });
    await writeAudit({
      adminUserId: admin.id,
      action: 'admin.login.failed',
      entityType: 'AdminUser',
      entityId: admin.id,
      after: { reason, locked: lock },
      ip,
    });
    return { ok: false, reason: lock ? 'locked' : 'invalid' };
  };

  if (!(await bcrypt.compare(input.password, admin.passwordHash))) return fail('password');

  let mfa: 'ok' | 'setup' = 'setup';
  if (admin.totpEnabledAt && admin.totpSecretEncrypted) {
    const code = (input.code ?? '').trim();
    const secret = decryptSecret(admin.totpSecretEncrypted);
    const counter = verifyTotp(secret, code, now.getTime(), 1, admin.lastTotpStep);
    if (counter != null) {
      await prisma.adminUser.update({ where: { id: admin.id }, data: { lastTotpStep: counter } });
    } else {
      const hash = sha256Hex(code.toLowerCase());
      if (!code || !admin.recoveryCodeHashes.includes(hash)) return fail('code');
      await prisma.adminUser.update({
        where: { id: admin.id },
        data: { recoveryCodeHashes: admin.recoveryCodeHashes.filter((h) => h !== hash) },
      });
      await writeAudit({
        adminUserId: admin.id,
        action: 'admin.recovery_code.used',
        entityType: 'AdminUser',
        entityId: admin.id,
        ip,
      });
    }
    mfa = 'ok';
  }

  await prisma.adminUser.update({
    where: { id: admin.id },
    data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now },
  });
  await writeAudit({
    adminUserId: admin.id,
    action: 'admin.login.success',
    entityType: 'AdminUser',
    entityId: admin.id,
    after: { mfa },
    ip,
  });
  return {
    ok: true,
    admin: {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      locale: admin.locale === 'en' ? 'en' : 'hu',
      mfa,
    },
  };
}
