import { prisma } from '@/server/db';

/** At most this many learnings are active per area; a new one retires the oldest. */
export const MAX_ACTIVE_LEARNINGS = 20;

/** The active lessons of an area, newest first (they go into the cached prefix of the area's prompts). */
export async function activeLearnings(area: string): Promise<string[]> {
  const rows = await prisma.learningNote.findMany({
    where: { area, active: true },
    orderBy: { createdAt: 'desc' },
    take: MAX_ACTIVE_LEARNINGS,
    select: { insight: true },
  });
  return rows.map((r) => r.insight);
}
