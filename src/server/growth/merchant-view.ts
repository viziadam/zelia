import type { MerchantProduct, MerchantSummary } from '@/domain/growth/merchant';
import { prisma } from '@/server/db';
import { loadMerchantSnapshot } from './merchant-store';

export type MerchantRow = MerchantProduct & {
  /** The shop's product for this SKU, to link the problem to; null when the SKU is unknown. */
  productId: string | null;
  name: string | null;
};
export type MerchantView = {
  day: string | null;
  summary: MerchantSummary | null;
  rows: MerchantRow[];
};

const ORDER = { disapproved: 0, demoted: 1, pending: 2, approved: 3 } as const;

export async function getMerchantView(): Promise<MerchantView> {
  const snap = await loadMerchantSnapshot();
  if (!snap) return { day: null, summary: null, rows: [] };
  const products = await prisma.product.findMany({
    where: { sku: { in: snap.products.map((p) => p.offerId) } },
    select: { id: true, sku: true, translations: { select: { locale: true, name: true } } },
  });
  const bySku = new Map(products.map((p) => [p.sku, p]));
  const rows = snap.products
    .map((p) => {
      const own = bySku.get(p.offerId);
      const name =
        own?.translations.find((t) => t.locale === 'ro')?.name ??
        own?.translations[0]?.name ??
        null;
      return { ...p, productId: own?.id ?? null, name };
    })
    .sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.offerId.localeCompare(b.offerId));
  return { day: snap.day, summary: snap.summary, rows };
}
