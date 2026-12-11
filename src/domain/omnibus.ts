/**
 * "Cel mai mic preț din ultimele 30 de zile" (Omnibus, SPEC 8.1): the reference price of a discount is
 * the lowest price in force during the 30 days before the current price took effect.
 */

export type PricePoint = { priceBani: number; effectiveFrom: Date };

const DAY_MS = 86_400_000;

/** Null when there is no history before the current price (nothing to compare with). */
export function lowestPriorPrice(
  history: readonly PricePoint[],
  now: Date,
  days = 30,
): number | null {
  const sorted = [...history]
    .filter((p) => p.effectiveFrom.getTime() <= now.getTime())
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
  const current = sorted.at(-1);
  if (!current) return null;
  const end = current.effectiveFrom.getTime();
  const start = end - days * DAY_MS;
  const prices: number[] = [];
  let inForceAtStart: PricePoint | undefined;
  for (const p of sorted) {
    const t = p.effectiveFrom.getTime();
    if (t >= end) break;
    if (t <= start) inForceAtStart = p;
    else prices.push(p.priceBani);
  }
  if (inForceAtStart) prices.push(inForceAtStart.priceBani);
  return prices.length ? Math.min(...prices) : null;
}
