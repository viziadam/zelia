import type { Bani } from './money';

/**
 * Coupons (SPEC 5.7). Pure and integer-only. A coupon is checked against the cart lines as they are
 * priced after the sale price (step 1) and the volume discount (step 2); the coupon is step 3.
 *
 * `combinable` decides how a coupon meets the other discounts:
 *  - combinable: it applies to every eligible line, sale lines and volume-discounted carts included;
 *  - not combinable: it applies to regular-price lines only, and is refused when a volume discount is
 *    in force or when no regular-price eligible line is left.
 */

export type CouponType = 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';

export type CouponRule = {
  id: string;
  code: string;
  type: CouponType;
  /** Basis points for PERCENT (10% = 1000), bani for FIXED, unused for FREE_SHIPPING. */
  value: number;
  minCartBani: Bani;
  startsAt: Date | null;
  endsAt: Date | null;
  maxRedemptions: number | null;
  maxPerCustomer: number | null;
  combinable: boolean;
  enabled: boolean;
  /** Empty = the whole cart; otherwise a line must match a product or a category (ancestors included). */
  targetProductIds: readonly string[];
  targetCategoryIds: readonly string[];
};

export type CouponLine = {
  productId: string;
  /** The product's categories plus their ancestors. */
  categoryIds: readonly string[];
  lineTotalBani: Bani;
  /** The unit price is already reduced by an active promotion. */
  onSale: boolean;
};

export type CouponUsage = {
  /** Redemptions of this coupon by anyone. */
  total: number;
  /** Redemptions by this customer (same e-mail or same account). */
  byCustomer: number;
};

export type CouponRejection =
  | 'not_found'
  | 'disabled'
  | 'not_started'
  | 'expired'
  | 'min_cart'
  | 'limit_reached'
  | 'customer_limit'
  | 'no_eligible'
  | 'not_combinable';

export type CouponResult =
  | { ok: true; discountBani: Bani; freeShipping: boolean; eligibleBani: Bani }
  | { ok: false; reason: CouponRejection; minCartBani?: Bani };

const CODE = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

/** Upper-case, no surrounding or inner spaces; `null` when the result is not a plausible code. */
export function normalizeCouponCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.replace(/\s+/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}

export function lineMatches(rule: CouponRule, line: CouponLine): boolean {
  if (rule.targetProductIds.length === 0 && rule.targetCategoryIds.length === 0) return true;
  return (
    rule.targetProductIds.includes(line.productId) ||
    line.categoryIds.some((c) => rule.targetCategoryIds.includes(c))
  );
}

export function evaluateCoupon(args: {
  coupon: CouponRule;
  lines: readonly CouponLine[];
  /** Goods total after the sale price and the volume discount. */
  cartBani: Bani;
  /** Volume discount already granted on this cart. */
  volumeDiscountBani: Bani;
  usage: CouponUsage;
  now: Date;
}): CouponResult {
  const { coupon: c, lines, cartBani, volumeDiscountBani, usage, now } = args;
  if (!c.enabled) return { ok: false, reason: 'disabled' };
  if (c.startsAt && now.getTime() < c.startsAt.getTime())
    return { ok: false, reason: 'not_started' };
  if (c.endsAt && now.getTime() >= c.endsAt.getTime()) return { ok: false, reason: 'expired' };
  if (c.maxRedemptions != null && usage.total >= c.maxRedemptions)
    return { ok: false, reason: 'limit_reached' };
  if (c.maxPerCustomer != null && usage.byCustomer >= c.maxPerCustomer)
    return { ok: false, reason: 'customer_limit' };
  if (cartBani < c.minCartBani)
    return { ok: false, reason: 'min_cart', minCartBani: c.minCartBani };
  if (!c.combinable && volumeDiscountBani > 0) return { ok: false, reason: 'not_combinable' };

  const eligible = lines.filter((l) => lineMatches(c, l) && (c.combinable || !l.onSale));
  const rawBase = eligible.reduce((s, l) => s + l.lineTotalBani, 0);
  if (rawBase <= 0) {
    const matchedButOnSale = lines.some((l) => lineMatches(c, l) && l.onSale);
    return {
      ok: false,
      reason: !c.combinable && matchedButOnSale ? 'not_combinable' : 'no_eligible',
    };
  }
  // The volume discount was granted on the whole cart: take the same share off the eligible lines.
  const goods = lines.reduce((s, l) => s + l.lineTotalBani, 0);
  const eligibleBani =
    volumeDiscountBani > 0 && goods > 0
      ? Math.floor((rawBase * Math.max(0, goods - volumeDiscountBani)) / goods)
      : rawBase;

  if (c.type === 'FREE_SHIPPING')
    return { ok: true, discountBani: 0, freeShipping: true, eligibleBani };
  const raw =
    c.type === 'PERCENT' ? Math.round((eligibleBani * c.value) / 10_000) : Math.max(0, c.value);
  return {
    ok: true,
    discountBani: Math.min(raw, eligibleBani),
    freeShipping: false,
    eligibleBani,
  };
}
