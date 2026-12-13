/**
 * Pricing helper for the admin (SPEC 5.2): supplier price in HUF → cost in bani → selling price from a margin.
 * Everything is integer arithmetic; the exchange rate is kept as integer micro-RON per forint (12800 = 0.0128 RON/HUF).
 */

export type Rounding = 'none' | '00' | '99';

export const isRounding = (v: unknown): v is Rounding => v === 'none' || v === '00' || v === '99';

/** RON per HUF → micro-RON per HUF (integer). */
export function toRateMicro(ronPerHuf: number): number {
  if (!Number.isFinite(ronPerHuf) || ronPerHuf <= 0)
    throw new Error('Exchange rate must be positive');
  return Math.round(ronPerHuf * 1_000_000);
}

/** Supplier price (whole HUF) in bani. Null when there is no price to convert. */
export function costBani(hufAmount: number | null, rateMicro: number): number | null {
  if (hufAmount == null || !Number.isInteger(hufAmount) || hufAmount <= 0) return null;
  // huf * (rateMicro / 1e6) RON * 100 bani = huf * rateMicro / 10 000
  return Math.round((hufAmount * rateMicro) / 10_000);
}

/** ",99" pricing rounds up to the next whole leu minus one ban; "00" rounds up to a whole leu. */
export function roundPrice(bani: number, rounding: Rounding): number {
  if (rounding === 'none') return bani;
  if (rounding === '00') return Math.ceil(bani / 100) * 100;
  // the next price ending in 99 that is not below the input (a price already ending in 99 stays)
  return Math.ceil((bani + 1) / 100) * 100 - 1;
}

/** Selling price so that `marginPercent` of it is margin: price = cost / (1 - margin). */
export function priceFromMargin(
  cost: number | null,
  marginPct: number,
  rounding: Rounding,
): number | null {
  if (cost == null || !Number.isFinite(marginPct) || marginPct < 0 || marginPct >= 100) return null;
  return roundPrice(Math.round((cost * 100) / (100 - marginPct)), rounding);
}

/** Margin as a share of the selling price, rounded to one decimal; null when it cannot be computed. */
export function marginPercent(priceBani: number, cost: number | null): number | null {
  if (cost == null || priceBani <= 0) return null;
  return Math.round(((priceBani - cost) * 1000) / priceBani) / 10;
}

export type MarginWarning = 'below_minimum' | 'loss';

export function marginWarning(margin: number | null, minimum: number): MarginWarning | null {
  if (margin == null) return null;
  if (margin < 0) return 'loss';
  return margin < minimum ? 'below_minimum' : null;
}
