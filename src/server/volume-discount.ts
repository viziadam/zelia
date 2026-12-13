import type { VolumeTier } from '@/domain/volume-discount';
import { prisma } from '@/server/db';

/** All tiers (enabled or not), lowest threshold first. The list is tiny, so it is read on demand. */
export async function loadAllVolumeTiers(): Promise<VolumeTier[]> {
  const rows = await prisma.volumeDiscountTier.findMany({ orderBy: { minCartBani: 'asc' } });
  return rows.map((r) => ({
    minCartBani: r.minCartBani,
    percentBps: r.percentBps,
    enabled: r.enabled,
  }));
}

/** The tiers that currently apply. */
export async function loadVolumeTiers(): Promise<VolumeTier[]> {
  return (await loadAllVolumeTiers()).filter((t) => t.enabled);
}
