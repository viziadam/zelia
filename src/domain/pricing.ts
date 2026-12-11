import { freeShippingProgress, shippingCost, type CartTotals, type ShippingRule } from './cart';
import type { Bani } from './money';

/**
 * The order in which discounts meet the price (SPEC 5.7), all integer bani:
 *  1. sale price (already inside `subtotalBani`)
 *  2. volume discount
 *  3. coupon
 *  4. loyalty points
 *  5. shipping (free over a threshold, or by a free-shipping coupon) and the cash-on-delivery fee
 * Every discount is capped by what is left of the goods total, so the goods can reach 0 but never go
 * below it. Free shipping is judged on the goods after steps 2–3 (points are a payment, not a price).
 */
export type DiscountInput = {
  subtotalBani: Bani;
  volumeDiscountBani?: Bani;
  couponDiscountBani?: Bani;
  freeShippingCoupon?: boolean;
  pointsDiscountBani?: Bani;
};

export type DiscountedTotals = {
  volumeDiscountBani: Bani;
  couponDiscountBani: Bani;
  pointsDiscountBani: Bani;
  /** Goods total before shipping, after every discount. */
  goodsBani: Bani;
  shippingBani: Bani;
  codFeeBani: Bani;
  totalBani: Bani;
};

const cap = (wanted: number | undefined, left: number) =>
  Math.max(0, Math.min(Math.trunc(wanted ?? 0), left));

export function discountedTotals(
  input: DiscountInput,
  shipping: ShippingRule | null,
  codFeeBani = 0,
): DiscountedTotals {
  const volume = cap(input.volumeDiscountBani, input.subtotalBani);
  const afterVolume = input.subtotalBani - volume;
  const coupon = cap(input.couponDiscountBani, afterVolume);
  const afterCoupon = afterVolume - coupon;
  const points = cap(input.pointsDiscountBani, afterCoupon);
  const goodsBani = afterCoupon - points;
  const shippingBani =
    !shipping || input.freeShippingCoupon ? 0 : shippingCost(shipping, afterCoupon);
  const fee = input.subtotalBani > 0 ? codFeeBani : 0;
  return {
    volumeDiscountBani: volume,
    couponDiscountBani: coupon,
    pointsDiscountBani: points,
    goodsBani,
    shippingBani,
    codFeeBani: fee,
    totalBani: goodsBani + shippingBani + fee,
  };
}

/**
 * The cart totals with the volume discount and the coupon taken off, in that order: the discounts
 * come off the goods, the free-shipping progress and the shipping are judged on what is left, and a
 * free-shipping coupon waives the shipping.
 */
export function applyDiscountsToTotals(
  totals: CartTotals,
  shipping: ShippingRule | null,
  discounts: {
    volumeDiscountBani?: Bani;
    coupon?: { discountBani: Bani; freeShipping: boolean } | null;
    pointsDiscountBani?: Bani;
  },
): CartTotals {
  const coupon = discounts.coupon ?? null;
  if (!(discounts.volumeDiscountBani ?? 0) && !coupon && !(discounts.pointsDiscountBani ?? 0))
    return totals;
  const d = discountedTotals(
    {
      subtotalBani: totals.subtotalBani,
      volumeDiscountBani: discounts.volumeDiscountBani,
      couponDiscountBani: coupon?.discountBani,
      freeShippingCoupon: coupon?.freeShipping,
      pointsDiscountBani: discounts.pointsDiscountBani,
    },
    shipping,
  );
  return {
    ...totals,
    volumeDiscountBani: d.volumeDiscountBani,
    couponDiscountBani: d.couponDiscountBani,
    pointsDiscountBani: d.pointsDiscountBani,
    shippingBani: d.shippingBani,
    freeShipping: coupon?.freeShipping
      ? null
      : freeShippingProgress(d.goodsBani + d.pointsDiscountBani, shipping?.freeOverBani ?? null),
    totalBani: d.totalBani,
  };
}
