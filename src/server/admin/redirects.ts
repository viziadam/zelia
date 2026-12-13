import { validateRedirect, type RedirectInput } from '@/domain/seo';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { clearRedirectCache } from '@/server/seo/redirects';

export type RedirectRow = {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: number;
  hits: number;
  createdAt: Date;
};

export async function listRedirects(): Promise<RedirectRow[]> {
  return prisma.redirect.findMany({ orderBy: { createdAt: 'desc' }, take: 500 });
}

export async function createRedirect(
  adminId: string,
  input: RedirectInput,
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const existing = new Map(
    (await prisma.redirect.findMany({ select: { fromPath: true, toPath: true } })).map((r) => [
      r.fromPath,
      r.toPath,
    ]),
  );
  const v = validateRedirect(input, existing);
  if (!v.ok) return v;
  try {
    const row = await prisma.redirect.create({ data: v.value });
    await writeAudit({
      adminUserId: adminId,
      action: 'redirect.create',
      entityType: 'Redirect',
      entityId: row.id,
      after: v.value,
    });
  } catch {
    // The unique index caught a concurrent duplicate.
    return { ok: false, errors: { from: 'duplicate' } };
  }
  clearRedirectCache();
  return { ok: true };
}

export async function deleteRedirect(adminId: string, id: string): Promise<boolean> {
  const row = await prisma.redirect.findUnique({ where: { id } });
  if (!row) return false;
  await prisma.redirect.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'redirect.delete',
    entityType: 'Redirect',
    entityId: id,
    before: { fromPath: row.fromPath, toPath: row.toPath, statusCode: row.statusCode },
  });
  clearRedirectCache();
  return true;
}
