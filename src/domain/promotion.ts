/**
 * Automatic promotions (SPEC 5.7): when one is active, which price results, how it is shown and the
 * price timeline for the Omnibus "lowest price in the last 30 days" note. Pure functions, whole bani.
 */
import type { PricePoint } from './omnibus';

export type PromotionType = 'PERCENT' | 'FIXED_PRICE';

export type PromotionRule = {
  id: string;
  type: PromotionType;
  /** Basis points for PERCENT (20% = 2000); bani (the sale price) for FIXED_PRICE. */
  value: number;
  startsAt: Date;
  endsAt: Date | null;
  showCountdown: boolean;
  badgeText?: string | null;
};

/** Starts at `startsAt` (inclusive) and ends at `endsAt` (exclusive): no job is needed to switch it. */
export function isActive(r: PromotionRule, now: Date): boolean {
  const t = now.getTime();
  return r.startsAt.getTime() <= t && (r.endsAt === null || t < r.endsAt.getTime());
}

/** The sale price for a base price, or null when the rule would not make it cheaper. */
export function promoPrice(baseBani: number, r: PromotionRule): number | null {
  let price: number;
  if (r.type === 'PERCENT') {
    if (!Number.isInteger(r.value) || r.value <= 0 || r.value >= 10_000) return null;
    price = Math.round((baseBani * (10_000 - r.value)) / 10_000);
  } else {
    price = r.value;
  }
  return Number.isInteger(price) && price > 0 && price < baseBani ? price : null;
}

/** Of the active promotions, the one giving the lowest price. */
export function bestPromotion(
  baseBani: number,
  rules: readonly PromotionRule[],
  now: Date,
): { rule: PromotionRule; priceBani: number } | null {
  let best: { rule: PromotionRule; priceBani: number } | null = null;
  for (const rule of rules) {
    if (!isActive(rule, now)) continue;
    const price = promoPrice(baseBani, rule);
    if (price !== null && (best === null || price < best.priceBani))
      best = { rule, priceBani: price };
  }
  return best;
}

export type SaleState = {
  priceBani: number;
  compareAtBani: number | null;
  promotionId: string | null;
  badgeText: string | null;
  /** Set only when the winning promotion has an end and its countdown is switched on. */
  countdownEndsAt: Date | null;
  /** When the winning promotion ends (also without a countdown); for `priceValidUntil`. */
  endsAt: Date | null;
};

/** The displayed price: the promotion price, with the regular (or higher manual old) price struck through. */
export function saleState(a: {
  priceBani: number;
  compareAtBani: number | null;
  rules: readonly PromotionRule[];
  now: Date;
}): SaleState {
  const best = bestPromotion(a.priceBani, a.rules, a.now);
  if (!best) {
    return {
      priceBani: a.priceBani,
      compareAtBani: a.compareAtBani,
      promotionId: null,
      badgeText: null,
      countdownEndsAt: null,
      endsAt: null,
    };
  }
  const manualOld =
    a.compareAtBani !== null && a.compareAtBani > a.priceBani ? a.compareAtBani : null;
  return {
    priceBani: best.priceBani,
    compareAtBani: manualOld ?? a.priceBani,
    promotionId: best.rule.id,
    badgeText: best.rule.badgeText?.trim() || null,
    countdownEndsAt: best.rule.showCountdown ? best.rule.endsAt : null,
    endsAt: best.rule.endsAt,
  };
}

export type PromotionTargetSpec = {
  productId?: string | null;
  categoryId?: string | null;
  variantGroupCode?: string | null;
};

/** `categoryIds` must already contain the ancestors of the product's categories. */
export function promotionMatches(
  targets: readonly PromotionTargetSpec[],
  ctx: { productId: string; categoryIds: readonly string[]; variantGroupCode: string | null },
): boolean {
  return targets.some(
    (t) =>
      (t.productId != null && t.productId === ctx.productId) ||
      (t.categoryId != null && ctx.categoryIds.includes(t.categoryId)) ||
      (t.variantGroupCode != null && t.variantGroupCode === ctx.variantGroupCode),
  );
}

/**
 * The price that was really in force over time: the base price history combined with the promotion
 * windows. Consecutive equal prices are merged, so a promotion that is extended or followed by another
 * at the same price counts as one reduction. Feed the result to `lowestPriorPrice`.
 */
export function effectivePriceHistory(
  base: readonly PricePoint[],
  rules: readonly PromotionRule[],
  now: Date,
): PricePoint[] {
  const sorted = [...base]
    .filter((p) => p.effectiveFrom.getTime() <= now.getTime())
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime());
  const first = sorted[0];
  if (!first) return [];
  const times = new Set<number>(sorted.map((p) => p.effectiveFrom.getTime()));
  for (const r of rules) {
    for (const t of [r.startsAt.getTime(), r.endsAt?.getTime()]) {
      if (t !== undefined && t >= first.effectiveFrom.getTime() && t <= now.getTime()) times.add(t);
    }
  }
  const out: PricePoint[] = [];
  for (const t of [...times].sort((a, b) => a - b)) {
    const at = new Date(t);
    const basePrice = [...sorted].reverse().find((p) => p.effectiveFrom.getTime() <= t)!.priceBani;
    const price = bestPromotion(basePrice, rules, at)?.priceBani ?? basePrice;
    if (out.at(-1)?.priceBani !== price) out.push({ priceBani: price, effectiveFrom: at });
  }
  return out;
}
