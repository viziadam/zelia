import { VolumeDiscountEditor } from '@/components/admin/volume-discounts/volume-discount-editor';
import { formatBaniInput } from '@/domain/product-form';
import { loadAllVolumeTiers } from '@/server/volume-discount';
import { requireAdmin } from '@/server/admin-guard';

export default async function VolumeDiscountsPage() {
  await requireAdmin({ area: 'marketing' });
  const tiers = await loadAllVolumeTiers();
  return (
    <VolumeDiscountEditor
      initial={tiers.map((t) => ({
        minCart: formatBaniInput(t.minCartBani),
        percent: String(t.percentBps / 100).replace('.', ','),
        enabled: t.enabled,
      }))}
    />
  );
}
