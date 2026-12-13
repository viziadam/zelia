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

// TODO(owner-decision): fallback rate when no rate has ever been stored; cost basis defaults to gross (see PROGRESS "Döntésre vár").
const PRICING_KEYS = [
  'pricing.marginPercent',
  'pricing.minMarginPercent',
  'pricing.rounding',
  'pricing.costBasis',
  'fx.source',
  'fx.manual.HUF_RON',
];
const FALLBACK_RATE_RON_PER_HUF = 0.0128;

export async function getPricingSettings(): Promise<PricingSettings> {
  const rows = await prisma.setting.findMany({
    where: { key: { in: PRICING_KEYS }, encrypted: false },
  });
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  // Manual source: the rate typed in the admin. BNR source: the newest BNR rate, else any stored one.
  const manual = s['fx.source'] === 'MANUAL' ? s['fx.manual.HUF_RON'] : null;
  let hufRon: number | undefined = typeof manual === 'number' && manual > 0 ? manual : undefined;
  if (hufRon === undefined) {
    const rate =
      (await prisma.exchangeRate.findFirst({
        where: { pair: 'HUF_RON', source: 'bnr' },
        orderBy: { date: 'desc' },
      })) ??
      (await prisma.exchangeRate.findFirst({
        where: { pair: 'HUF_RON' },
        orderBy: { date: 'desc' },
      }));
    hufRon = rate?.rate;
  }
  return {
    marginPercent: num(s['pricing.marginPercent'], 45),
    minMarginPercent: num(s['pricing.minMarginPercent'], 20),
    rounding: isRounding(s['pricing.rounding']) ? s['pricing.rounding'] : '99',
    costBasis: s['pricing.costBasis'] === 'net' ? 'net' : 'gross',
    rateMicro: toRateMicro(hufRon ?? FALLBACK_RATE_RON_PER_HUF),
  };
}
