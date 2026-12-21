import { prisma } from '@/server/db';
import type { MerchantSnapshot, MerchantStore } from './merchant';

const SNAPSHOT_KEY = 'merchant.snapshot';

export const prismaMerchantStore: MerchantStore = {
  async saveDay(day, rows, snapshot) {
    const date = new Date(`${day}T00:00:00Z`);
    await prisma.$transaction(async (tx) => {
      await tx.metricDaily.deleteMany({ where: { source: 'merchant', date } });
      await tx.metricDaily.createMany({
        data: rows.map((r) => ({
          date,
          source: 'merchant',
          metric: r.metric,
          dims: r.dims,
          dimsKey: r.dimsKey,
          value: BigInt(r.value),
        })),
        skipDuplicates: true,
      });
      const value = JSON.parse(JSON.stringify(snapshot));
      await tx.setting.upsert({
        where: { key: SNAPSHOT_KEY },
        create: { key: SNAPSHOT_KEY, value },
        update: { value },
      });
    });
  },
};

export async function loadMerchantSnapshot(): Promise<MerchantSnapshot | null> {
  const row = await prisma.setting.findUnique({ where: { key: SNAPSHOT_KEY } });
  const v = row?.value as Partial<MerchantSnapshot> | null;
  if (!v || typeof v.day !== 'string' || !v.summary || !Array.isArray(v.products)) return null;
  return v as MerchantSnapshot;
}
