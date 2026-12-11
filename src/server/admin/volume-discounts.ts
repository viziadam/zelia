import { validateTierForm, type TierFormResult, type TierFormRow } from '@/domain/volume-discount';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

/** Replaces the whole tier list (it is short and edited as one table). */
export async function saveVolumeTiers(
  adminId: string,
  rows: readonly TierFormRow[],
): Promise<TierFormResult> {
  const v = validateTierForm(rows);
  if (!v.ok) return v;
  const before = await prisma.volumeDiscountTier.findMany({ orderBy: { minCartBani: 'asc' } });
  await prisma.$transaction([
    prisma.volumeDiscountTier.deleteMany({}),
    prisma.volumeDiscountTier.createMany({ data: v.tiers }),
  ]);
  await writeAudit({
    adminUserId: adminId,
    action: 'volumeDiscount.update',
    entityType: 'VolumeDiscountTier',
    entityId: 'all',
    before: before.map((t) => ({ min: t.minCartBani, bps: t.percentBps, enabled: t.enabled })),
    after: v.tiers.map((t) => ({ min: t.minCartBani, bps: t.percentBps, enabled: t.enabled })),
  });
  return v;
}
