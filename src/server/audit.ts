import type { Prisma } from '@/generated/prisma/client';
import { prisma } from './db';

const SECRET_KEY =
  /pass(word)?|secret|token|api[-_]?key|credential|authorization|totp|recovery|hash/i;

/** Deep-copies a value replacing secret-looking fields so audit entries never contain secrets. */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (value == null || depth > 6) return value ?? null;
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SECRET_KEY.test(k) ? '[REDACTED]' : redactSecrets(v, depth + 1),
      ]),
    );
  }
  return value;
}

export type AuditInput = {
  adminUserId?: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
};

export async function writeAudit(input: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      adminUserId: input.adminUserId ?? null,
      action: input.action,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      before: redactSecrets(input.before) as Prisma.InputJsonValue,
      after: redactSecrets(input.after) as Prisma.InputJsonValue,
      ip: input.ip ?? null,
    },
  });
}
