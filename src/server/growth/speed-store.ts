import { prisma } from '@/server/db';
import type { SpeedStore } from './speed';

export const prismaSpeedStore: SpeedStore = {
  async saveRows(source, day, rows) {
    const date = new Date(`${day}T00:00:00Z`);
    const keys = [...new Set(rows.map((r) => r.dimsKey))];
    await prisma.$transaction(async (tx) => {
      await tx.metricDaily.deleteMany({ where: { source, date, dimsKey: { in: keys } } });
      await tx.metricDaily.createMany({
        data: rows.map((r) => ({
          date,
          source,
          metric: r.metric,
          dims: r.dims,
          dimsKey: r.dimsKey,
          value: BigInt(r.value),
        })),
        skipDuplicates: true,
      });
    });
  },
  async lastPsiDay() {
    const a = await prisma.metricDaily.aggregate({
      where: { source: 'psi' },
      _max: { date: true },
    });
    return a._max.date?.toISOString().slice(0, 10) ?? null;
  },
};
