import type { Bani } from './money';

/**
 * Cart pricing (SPEC 4.5). Pure and integer-only: amounts are bani. Discounts (coupons, points) and
 * the cash-on-delivery fee join the totals in the checkout and promotion slices.
 */

export const MAX_LINE_QUANTITY = 99;
export const MAX_CART_LINES = 40;

export type CartLineInput = {
  productId: string;
  quantity: number;
  unitPriceBani: Bani;
  /** Regular price when the product is on sale. */
  compareAtBani: Bani | null;
  /** Sellable quantity right now (stock minus buffer). */
  available: number;
};

export type ShippingRule = { priceBani: Bani; freeOverBani: Bani | null };

export type LineIssue = 'out_of_stock' | 'quantity_reduced';

export type PricedLine = CartLineInput & {
  /** Quantity that is actually charged: the requested one, capped by stock. */
  effectiveQuantity: number;
  lineTotalBani: Bani;
  lineSavingsBani: Bani;
  issue: LineIssue | null;
};

export type FreeShippingProgress = {
  thresholdBani: Bani;
  remainingBani: Bani;
  /** 0–100, whole percent. */
  percent: number;
  reached: boolean;
};

export type CartTotals = {
  lines: PricedLine[];
  /** Units that are actually charged. */
  itemCount: number;
  subtotalBani: Bani;
  /** Volume discount (step 2 of the discount order); 0 when no tier is reached. */
  volumeDiscountBani: Bani;
  /** Coupon discount (step 3 of the discount order); 0 until a coupon is applied. */
  couponDiscountBani: Bani;
  /** Loyalty points paid with (step 4 of the discount order); 0 until points are redeemed. */
  pointsDiscountBani: Bani;
  /** Total saved against compare-at prices. */
  savingsBani: Bani;
  shippingBani: Bani;
  freeShipping: FreeShippingProgress | null;
  totalBani: Bani;
  hasIssues: boolean;
};

function assertInt(n: number, what: string): void {
  if (!Number.isInteger(n)) throw new Error(`${what} must be an integer, got ${n}`);
}

/** Whole quantity within 0..min(99, available); 0 for junk input. */
export function clampQuantity(requested: number, available: number): number {
  if (!Number.isFinite(requested)) return 0;
  const q = Math.trunc(requested);
  return Math.max(0, Math.min(q, MAX_LINE_QUANTITY, Math.max(0, Math.trunc(available))));
}

export function shippingCost(rule: ShippingRule, subtotalBani: Bani): Bani {
  if (subtotalBani <= 0) return 0;
  if (rule.freeOverBani != null && subtotalBani >= rule.freeOverBani) return 0;
  return rule.priceBani;
}

export function freeShippingProgress(
  goodsBani: Bani,
  threshold: Bani | null,
): FreeShippingProgress | null {
  if (threshold == null || threshold <= 0 || goodsBani <= 0) return null;
  return {
    thresholdBani: threshold,
    remainingBani: Math.max(0, threshold - goodsBani),
    percent: Math.min(100, Math.floor((goodsBani * 100) / threshold)),
    reached: goodsBani >= threshold,
  };
}

export function priceCart(lines: CartLineInput[], shipping: ShippingRule | null): CartTotals {
  const priced = lines.map((l): PricedLine => {
    assertInt(l.unitPriceBani, 'unit price');
    assertInt(l.quantity, 'quantity');
    const effective = Math.min(l.quantity, Math.max(0, l.available));
    const issue: LineIssue | null =
      l.available <= 0 ? 'out_of_stock' : effective < l.quantity ? 'quantity_reduced' : null;
    const saving =
      l.compareAtBani != null && l.compareAtBani > l.unitPriceBani
        ? (l.compareAtBani - l.unitPriceBani) * effective
        : 0;
    return {
      ...l,
      effectiveQuantity: effective,
      lineTotalBani: l.unitPriceBani * effective,
      lineSavingsBani: saving,
      issue,
    };
  });
  const subtotalBani = priced.reduce((s, l) => s + l.lineTotalBani, 0);
  const itemCount = priced.reduce((s, l) => s + l.effectiveQuantity, 0);
  const shippingBani = shipping ? shippingCost(shipping, subtotalBani) : 0;
  const freeShipping = freeShippingProgress(subtotalBani, shipping?.freeOverBani ?? null);
  return {
    lines: priced,
    itemCount,
    subtotalBani,
    volumeDiscountBani: 0,
    couponDiscountBani: 0,
    pointsDiscountBani: 0,
    savingsBani: priced.reduce((s, l) => s + l.lineSavingsBani, 0),
    shippingBani,
    freeShipping,
    totalBani: subtotalBani + shippingBani,
    hasIssues: priced.some((l) => l.issue !== null),
  };
}
