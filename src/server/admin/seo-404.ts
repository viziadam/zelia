import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { createRedirect } from '@/server/admin/redirects';

export type NotFoundRow = {
  id: string;
  path: string;
  count: number;
  lastSeenAt: Date;
  referrer: string | null;
};

/** The most requested missing addresses first (the ones worth a redirect). */
export async function listNotFound(): Promise<NotFoundRow[]> {
  return prisma.notFoundLog.findMany({
    orderBy: [{ count: 'desc' }, { lastSeenAt: 'desc' }],
    take: 300,
  });
}

/** One click: a 301 from the missing address to `to`, and the entry leaves the list. */
export async function redirectNotFound(
  adminId: string,
  id: string,
  to: string,
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const row = await prisma.notFoundLog.findUnique({ where: { id } });
  if (!row) return { ok: false, errors: { to: 'invalid' } };
  const r = await createRedirect(adminId, { from: row.path, to, status: 301 });
  if (!r.ok) return { ok: false, errors: { to: r.errors.to ?? r.errors.from ?? 'invalid' } };
  await prisma.notFoundLog.delete({ where: { id } });
  return { ok: true };
}

/** Removes an entry that needs no redirect (a typo, a scanner). */
export async function dismissNotFound(adminId: string, id: string): Promise<boolean> {
  const row = await prisma.notFoundLog.findUnique({ where: { id } });
  if (!row) return false;
  await prisma.notFoundLog.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'seo.404.dismiss',
    entityType: 'NotFoundLog',
    entityId: id,
    before: { path: row.path, count: row.count },
  });
  return true;
}
