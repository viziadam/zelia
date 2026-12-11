import { priceCart } from './cart';
import { describe, expect, it } from 'vitest';
import { applyDiscountsToTotals, discountedTotals } from './pricing';

const ship = { priceBani: 1999, freeOverBani: 30_000 };

describe('discountedTotals (SPEC 5.7 order)', () => {
  it('without discounts it is goods + shipping + COD fee', () => {
    expect(discountedTotals({ subtotalBani: 10_000 }, ship, 999)).toMatchObject({
      goodsBani: 10_000,
      shippingBani: 1999,
      codFeeBani: 999,
      totalBani: 12_998,
    });
  });
  it('applies volume, then coupon, then points, each capped by what is left', () => {
    const t = discountedTotals(
      {
        subtotalBani: 20_000,
        volumeDiscountBani: 1000,
        couponDiscountBani: 3000,
        pointsDiscountBani: 500,
      },
      null,
    );
    expect(t).toMatchObject({
      volumeDiscountBani: 1000,
      couponDiscountBani: 3000,
      pointsDiscountBani: 500,
      goodsBani: 15_500,
      totalBani: 15_500,
    });
    const capped = discountedTotals(
      { subtotalBani: 1000, couponDiscountBani: 5000, pointsDiscountBani: 5000 },
      null,
    );
    expect(capped).toMatchObject({ couponDiscountBani: 1000, pointsDiscountBani: 0, goodsBani: 0 });
  });
  it('the order matters: the coupon is capped by the goods left after the volume discount', () => {
    const t = discountedTotals(
      { subtotalBani: 10_000, volumeDiscountBani: 6000, couponDiscountBani: 6000 },
      null,
    );
    expect(t.couponDiscountBani).toBe(4000);
  });
  it('free shipping is judged on the goods after volume and coupon, not on points', () => {
    expect(discountedTotals({ subtotalBani: 31_000 }, ship).shippingBani).toBe(0);
    expect(
      discountedTotals({ subtotalBani: 31_000, couponDiscountBani: 3100 }, ship).shippingBani,
    ).toBe(1999);
    expect(
      discountedTotals({ subtotalBani: 31_000, pointsDiscountBani: 3100 }, ship).shippingBani,
    ).toBe(0);
  });
  it('a free-shipping coupon zeroes the shipping', () => {
    expect(
      discountedTotals({ subtotalBani: 5000, freeShippingCoupon: true }, ship, 999),
    ).toMatchObject({ shippingBani: 0, totalBani: 5999 });
  });
  it('an empty cart costs nothing, not even the COD fee', () => {
    expect(discountedTotals({ subtotalBani: 0 }, ship, 999).totalBani).toBe(0);
  });
  it('ignores negative and fractional discounts', () => {
    expect(
      discountedTotals({ subtotalBani: 1000, couponDiscountBani: -50 }, null).couponDiscountBani,
    ).toBe(0);
    expect(
      discountedTotals({ subtotalBani: 1000, couponDiscountBani: 50.9 }, null).couponDiscountBani,
    ).toBe(50);
  });
});

describe('applyDiscountsToTotals', () => {
  const base = priceCart(
    [{ productId: 'a', quantity: 1, unitPriceBani: 31_000, compareAtBani: null, available: 5 }],
    ship,
  );
  it('leaves the totals alone without a coupon', () => {
    expect(applyDiscountsToTotals(base, ship, {})).toBe(base);
  });
  it('reduces the total and re-judges the shipping threshold on what is left', () => {
    const t = applyDiscountsToTotals(base, ship, {
      coupon: { discountBani: 3100, freeShipping: false },
    });
    expect(t).toMatchObject({
      couponDiscountBani: 3100,
      shippingBani: 1999,
      totalBani: 31_000 - 3100 + 1999,
    });
    expect(t.freeShipping?.remainingBani).toBe(2100);
  });
  it('a free-shipping coupon waives the shipping and hides the progress bar', () => {
    const small = priceCart(
      [{ productId: 'a', quantity: 1, unitPriceBani: 5000, compareAtBani: null, available: 5 }],
      ship,
    );
    expect(
      applyDiscountsToTotals(small, ship, {
        coupon: { discountBani: 0, freeShipping: true },
      }),
    ).toMatchObject({
      shippingBani: 0,
      freeShipping: null,
      totalBani: 5000,
    });
  });
  it('points are paid last and do not change the free-shipping judgement', () => {
    const t = applyDiscountsToTotals(base, ship, { pointsDiscountBani: 5000 });
    expect(t).toMatchObject({
      pointsDiscountBani: 5000,
      shippingBani: 0,
      totalBani: 31_000 - 5000,
    });
    expect(t.freeShipping?.remainingBani).toBe(0);
    const capped = applyDiscountsToTotals(base, ship, {
      coupon: { discountBani: 30_000, freeShipping: false },
      pointsDiscountBani: 5000,
    });
    expect(capped.pointsDiscountBani).toBe(1000);
  });
  it('takes the volume discount off first and the shipping threshold follows what is left', () => {
    // 31 000 − 500 still reaches the 30 000 threshold: free shipping stays
    expect(applyDiscountsToTotals(base, ship, { volumeDiscountBani: 500 })).toMatchObject({
      volumeDiscountBani: 500,
      shippingBani: 0,
      totalBani: 30_500,
    });
    // 31 000 − 1 240 falls below it: the shipping is charged
    const t = applyDiscountsToTotals(base, ship, { volumeDiscountBani: 1240 });
    expect(t).toMatchObject({
      volumeDiscountBani: 1240,
      couponDiscountBani: 0,
      shippingBani: 1999,
      totalBani: 31_000 - 1240 + 1999,
    });
    const both = applyDiscountsToTotals(base, ship, {
      volumeDiscountBani: 1240,
      coupon: { discountBani: 2000, freeShipping: false },
    });
    expect(both).toMatchObject({ shippingBani: 1999, totalBani: 31_000 - 1240 - 2000 + 1999 });
  });
});
