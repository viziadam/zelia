import { prisma } from '@/server/db';
import type { Ga4Store } from './ga4';

const CURSOR_KEY = 'ga4.cursor';
const BATCH = 1000;
const date = (day: string) => new Date(`${day}T00:00:00Z`);

export const prismaGa4Store: Ga4Store = {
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
  async replaceRange(start, end, rows) {
    await prisma.$transaction(async (tx) => {
      await tx.metricDaily.deleteMany({
        where: { source: 'ga4', date: { gte: date(start), lte: date(end) } },
      });
      for (let i = 0; i < rows.length; i += BATCH)
        await tx.metricDaily.createMany({
          data: rows.slice(i, i + BATCH).map((r) => ({
            date: date(r.date),
            source: 'ga4',
            metric: r.metric,
            dims: r.dims,
            dimsKey: r.dimsKey,
            locale: r.locale,
            value: BigInt(r.value),
          })),
          skipDuplicates: true,
        });
    });
  },
};

export async function ga4DataStatus(): Promise<{
  rows: number;
  firstDay: string | null;
  lastDay: string | null;
}> {
  const where = { source: 'ga4' };
  const [rows, agg] = await Promise.all([
    prisma.metricDaily.count({ where }),
    prisma.metricDaily.aggregate({ where, _min: { date: true }, _max: { date: true } }),
  ]);
  return {
    rows,
    firstDay: agg._min.date?.toISOString().slice(0, 10) ?? null,
    lastDay: agg._max.date?.toISOString().slice(0, 10) ?? null,
  };
}
