import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { encryptSecret } from '../../src/server/crypto';
import { base32Decode, generateTotpSecret, hotp, totpCounter } from '../../src/server/totp';

// Plain `pg` on purpose: the generated Prisma client is ESM-only and cannot be loaded by Playwright's loader.
export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
export const PASSWORD = 'E2e-test-password-1';

/** `stepOffset` lets a second login within the same 30 s step use the next code (replayed codes are rejected). */
export const currentCode = (secret: string, stepOffset = 0) =>
  hotp(base32Decode(secret), totpCounter(Date.now()) + stepOffset);

export async function createAdmin(role: 'OWNER' | 'OPERATOR', opts: { enrolled: boolean }) {
  const email = `e2e-${role.toLowerCase()}-${randomBytes(4).toString('hex')}@example.com`;
  const id = `e2e${randomBytes(8).toString('hex')}`;
  const secret = generateTotpSecret();
  await db.query(
    `INSERT INTO "AdminUser" (id, email, name, "passwordHash", role, "totpSecretEncrypted", "totpEnabledAt")
     VALUES ($1, $2, $3, $4, $5::"AdminRole", $6, $7)`,
    [
      id,
      email,
      `E2E ${role}`,
      await bcrypt.hash(PASSWORD, 4),
      role,
      opts.enrolled ? encryptSecret(secret) : null,
      opts.enrolled ? new Date() : null,
    ],
  );
  return { id, email, secret };
}

export async function deleteAdmin(id: string) {
  await db.query(`DELETE FROM "AuditLog" WHERE "adminUserId" = $1`, [id]);
  await db.query(`DELETE FROM "AdminUser" WHERE id = $1`, [id]);
}

export async function auditActions(adminUserId: string): Promise<string[]> {
  const res = await db.query<{ action: string }>(
    `SELECT action FROM "AuditLog" WHERE "adminUserId" = $1`,
    [adminUserId],
  );
  return res.rows.map((r) => r.action);
}

export async function adminRow(id: string) {
  const res = await db.query<{ totpEnabledAt: Date | null; recoveryCodeHashes: string[] }>(
    `SELECT "totpEnabledAt", "recoveryCodeHashes" FROM "AdminUser" WHERE id = $1`,
    [id],
  );
  return res.rows[0]!;
}
