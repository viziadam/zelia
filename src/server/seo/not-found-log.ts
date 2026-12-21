import { normalizeLoggedPath, shouldLogNotFound } from '@/domain/indexing';
import { prisma } from '@/server/db';

/** The log is a to-do list for the owner, not an archive: stop adding new addresses beyond this. */
const MAX_ROWS = 5000;

/** Records a missing storefront address (count + last seen); never throws, so a 404 stays a 404. */
export async function logNotFound(rawPath: string, referrer: string | null): Promise<void> {
  try {
    const path = normalizeLoggedPath(rawPath);
    if (!shouldLogNotFound(path)) return;
    const known = await prisma.notFoundLog.updateMany({
      where: { path },
      data: { count: { increment: 1 }, lastSeenAt: new Date(), ...(referrer ? { referrer } : {}) },
    });
    if (known.count > 0) return;
    if ((await prisma.notFoundLog.count()) >= MAX_ROWS) return;
    await prisma.notFoundLog
      .create({ data: { path, referrer: referrer?.slice(0, 300) ?? null } })
      .catch(() => undefined); // a concurrent request created it first
  } catch {
    // logging is best effort
  }
}
