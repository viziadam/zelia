'use server';

import QRCode from 'qrcode';
import { requireAdmin } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';
import { updateSession } from '@/server/auth';
import { decryptSecret, encryptSecret, sha256Hex } from '@/server/crypto';
import { prisma } from '@/server/db';
import {
  generateRecoveryCodes,
  generateTotpSecret,
  otpauthUri,
  totpCounter,
  verifyTotp,
} from '@/server/totp';

const issuer = () => process.env.BRAND_NAME || 'Shop admin';

/** Returns the pending TOTP secret (creating it on first use) with a QR code, for an admin who has not enrolled yet. */
export async function getEnrolment(adminId: string, email: string) {
  const admin = await prisma.adminUser.findUniqueOrThrow({ where: { id: adminId } });
  if (admin.totpEnabledAt) return null;
  let secret: string;
  if (admin.totpSecretEncrypted) secret = decryptSecret(admin.totpSecretEncrypted);
  else {
    secret = generateTotpSecret();
    await prisma.adminUser.update({
      where: { id: adminId },
      data: { totpSecretEncrypted: encryptSecret(secret) },
    });
  }
  const qr = await QRCode.toDataURL(otpauthUri(secret, email, issuer()), { margin: 1, width: 224 });
  return { secret, qr };
}

export type ConfirmState = { error?: 'invalid'; recoveryCodes?: string[] } | null;

export async function confirmTotpAction(
  _prev: ConfirmState,
  formData: FormData,
): Promise<ConfirmState> {
  const me = await requireAdmin({ allowSetup: true });
  const admin = await prisma.adminUser.findUniqueOrThrow({ where: { id: me.id } });
  if (admin.totpEnabledAt || !admin.totpSecretEncrypted) return { error: 'invalid' };

  const code = String(formData.get('code') ?? '').trim();
  const counter = verifyTotp(decryptSecret(admin.totpSecretEncrypted), code, Date.now(), 1, null);
  if (counter == null) return { error: 'invalid' };

  const recoveryCodes = generateRecoveryCodes(8);
  await prisma.adminUser.update({
    where: { id: me.id },
    data: {
      totpEnabledAt: new Date(),
      lastTotpStep: counter ?? totpCounter(Date.now()),
      recoveryCodeHashes: recoveryCodes.map((c) => sha256Hex(c)),
    },
  });
  await writeAudit({
    adminUserId: me.id,
    action: 'admin.2fa.enrolled',
    entityType: 'AdminUser',
    entityId: me.id,
  });
  await updateSession({ mfa: 'ok' });
  return { recoveryCodes };
}
