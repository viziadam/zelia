import { isRounding, toRateMicro, type Rounding } from '@/domain/margin';
import { prisma } from '@/server/db';

export type PricingSettings = {
  /** Default margin on the selling price, whole percent. */
  marginPercent: number;
  minMarginPercent: number;
  rounding: Rounding;
  /** Which supplier price is the cost: "gross" while the seller cannot deduct VAT (VAT-exempt sole proprietor). */
  costBasis: 'net' | 'gross';
  /** micro-RON per HUF, from the latest stored rate (or the fallback). */
  rateMicro: number;
};

// TODO(owner-decision): the cost basis (net/gross supplier price) and the fallback rate; both become settings in S1.14.
const FALLBACK_RATE_RON_PER_HUF = 0.0128;

export async function getPricingSettings(): Promise<PricingSettings> {
  const rows = await prisma.setting.findMany({
    where: { key: { startsWith: 'pricing.' }, encrypted: false },
  });
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const rate = await prisma.exchangeRate.findFirst({
    where: { pair: 'HUF_RON' },
    orderBy: { date: 'desc' },
  });
  return {
    marginPercent: num(s['pricing.marginPercent'], 45),
    minMarginPercent: num(s['pricing.minMarginPercent'], 20),
    rounding: isRounding(s['pricing.rounding']) ? s['pricing.rounding'] : '99',
    costBasis: s['pricing.costBasis'] === 'net' ? 'net' : 'gross',
    rateMicro: toRateMicro(rate?.rate ?? FALLBACK_RATE_RON_PER_HUF),
  };
}
