import { prisma } from '@/server/db';
import type { GscStore } from './gsc';

const CURSOR_KEY = 'gsc.cursor';

const BATCH = 1000;

export const prismaGscStore: GscStore = {
  async getCursor() {
    const row = await prisma.setting.findUnique({ where: { key: CURSOR_KEY } });
    return typeof row?.value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(row.value)
      ? row.value
      : null;
  },
  async setCursor(day) {
    await prisma.setting.upsert({
      where: { key: CURSOR_KEY },
      create: { key: CURSOR_KEY, value: day },
      update: { value: day },
    });
  },
  async replaceDay(day, rows) {
    const date = new Date(`${day}T00:00:00Z`);
    await prisma.$transaction(async (tx) => {
      await tx.searchQueryDaily.deleteMany({ where: { date } });
      for (let i = 0; i < rows.length; i += BATCH)
        await tx.searchQueryDaily.createMany({
          data: rows.slice(i, i + BATCH).map((r) => ({ date, ...r })),
          skipDuplicates: true,
        });
    });
  },
};

/** Rows and the newest day in the table, for the admin status line. */
export async function searchDataStatus(): Promise<{
  rows: number;
  firstDay: string | null;
  lastDay: string | null;
}> {
  const [rows, agg] = await Promise.all([
    prisma.searchQueryDaily.count(),
    prisma.searchQueryDaily.aggregate({ _min: { date: true }, _max: { date: true } }),
  ]);
  return {
    rows,
    firstDay: agg._min.date?.toISOString().slice(0, 10) ?? null,
    lastDay: agg._max.date?.toISOString().slice(0, 10) ?? null,
  };
}
