import { describe, expect, it } from 'vitest';
import { evaluateCoupon, normalizeCouponCode, type CouponLine, type CouponRule } from './coupon';

const NOW = new Date('2026-12-14T10:00:00Z');
const rule = (over: Partial<CouponRule> = {}): CouponRule => ({
  id: 'c1',
  code: 'TEST10',
  type: 'PERCENT',
  value: 1000,
  minCartBani: 0,
  startsAt: null,
  endsAt: null,
  maxRedemptions: null,
  maxPerCustomer: null,
  combinable: true,
  enabled: true,
  targetProductIds: [],
  targetCategoryIds: [],
  ...over,
});
const line = (over: Partial<CouponLine> = {}): CouponLine => ({
  productId: 'p1',
  categoryIds: ['cat-bags'],
  lineTotalBani: 10_000,
  onSale: false,
  ...over,
});
const run = (
  coupon: CouponRule,
  lines: CouponLine[],
  extra: { volume?: number; total?: number; byCustomer?: number; now?: Date } = {},
) => {
  const goods = lines.reduce((s, l) => s + l.lineTotalBani, 0);
  const volume = extra.volume ?? 0;
  return evaluateCoupon({
    coupon,
    lines,
    cartBani: goods - volume,
    volumeDiscountBani: volume,
    usage: { total: extra.total ?? 0, byCustomer: extra.byCustomer ?? 0 },
    now: extra.now ?? NOW,
  });
};

describe('normalizeCouponCode', () => {
  it('upper-cases and removes spaces', () => {
    expect(normalizeCouponCode('  welcome 10 ')).toBe('WELCOME10');
  });
  it('rejects junk', () => {
    expect(normalizeCouponCode('')).toBeNull();
    expect(normalizeCouponCode('ab')).toBeNull();
    expect(normalizeCouponCode('A'.repeat(40))).toBeNull();
    expect(normalizeCouponCode("x'; drop")).toBeNull();
    expect(normalizeCouponCode(42)).toBeNull();
  });
});

describe('evaluateCoupon amounts', () => {
  it('percent of the eligible goods, rounded to a whole ban', () => {
    expect(run(rule(), [line({ lineTotalBani: 3333 })])).toMatchObject({
      ok: true,
      discountBani: 333,
    });
    expect(run(rule({ value: 1050 }), [line({ lineTotalBani: 999 })])).toMatchObject({
      discountBani: 105,
    });
  });
  it('fixed amount never exceeds the goods', () => {
    expect(run(rule({ type: 'FIXED', value: 5000 }), [line()])).toMatchObject({
      discountBani: 5000,
    });
    expect(run(rule({ type: 'FIXED', value: 50_000 }), [line()])).toMatchObject({
      discountBani: 10_000,
    });
  });
  it('free shipping gives no price discount but flags the shipping', () => {
    expect(run(rule({ type: 'FREE_SHIPPING', value: 0 }), [line()])).toEqual({
      ok: true,
      discountBani: 0,
      freeShipping: true,
      eligibleBani: 10_000,
    });
  });
});

describe('evaluateCoupon eligibility', () => {
  it('refuses disabled, not yet started and expired coupons (end is exclusive)', () => {
    expect(run(rule({ enabled: false }), [line()])).toMatchObject({ reason: 'disabled' });
    expect(run(rule({ startsAt: new Date('2026-12-15T00:00:00Z') }), [line()])).toMatchObject({
      reason: 'not_started',
    });
    expect(run(rule({ endsAt: NOW }), [line()])).toMatchObject({ reason: 'expired' });
    expect(run(rule({ startsAt: NOW }), [line()])).toMatchObject({ ok: true });
  });
  it('checks the minimum cart value on the goods after the volume discount', () => {
    const c = rule({ minCartBani: 10_000 });
    expect(run(c, [line()])).toMatchObject({ ok: true });
    expect(run(c, [line({ lineTotalBani: 9999 })])).toMatchObject({
      ok: false,
      reason: 'min_cart',
      minCartBani: 10_000,
    });
    expect(run(c, [line()], { volume: 500 })).toMatchObject({ reason: 'min_cart' });
  });
  it('enforces the total and the per-customer limits', () => {
    expect(run(rule({ maxRedemptions: 5 }), [line()], { total: 4 })).toMatchObject({ ok: true });
    expect(run(rule({ maxRedemptions: 5 }), [line()], { total: 5 })).toMatchObject({
      reason: 'limit_reached',
    });
    expect(run(rule({ maxPerCustomer: 1 }), [line()], { byCustomer: 1 })).toMatchObject({
      reason: 'customer_limit',
    });
  });
  it('narrows to the targeted products and categories', () => {
    const lines = [
      line({ productId: 'a', categoryIds: ['bags'], lineTotalBani: 10_000 }),
      line({ productId: 'b', categoryIds: ['luggage'], lineTotalBani: 20_000 }),
    ];
    expect(run(rule({ targetCategoryIds: ['luggage'] }), lines)).toMatchObject({
      discountBani: 2000,
      eligibleBani: 20_000,
    });
    expect(run(rule({ targetProductIds: ['a'] }), lines)).toMatchObject({ discountBani: 1000 });
    expect(run(rule({ targetProductIds: ['zzz'] }), lines)).toMatchObject({
      reason: 'no_eligible',
    });
  });
});

describe('evaluateCoupon combinability', () => {
  const mixed = [
    line({ productId: 'reg', lineTotalBani: 10_000 }),
    line({ productId: 'sale', lineTotalBani: 10_000, onSale: true }),
  ];
  it('a combinable coupon also covers sale lines', () => {
    expect(run(rule(), mixed)).toMatchObject({ discountBani: 2000 });
  });
  it('a non-combinable coupon skips sale lines', () => {
    expect(run(rule({ combinable: false }), mixed)).toMatchObject({
      discountBani: 1000,
      eligibleBani: 10_000,
    });
  });
  it('a non-combinable coupon on a sale-only cart is refused as not combinable', () => {
    expect(run(rule({ combinable: false }), [line({ onSale: true })])).toMatchObject({
      ok: false,
      reason: 'not_combinable',
    });
  });
  it('a non-combinable coupon is refused when a volume discount applies', () => {
    expect(run(rule({ combinable: false }), [line()], { volume: 300 })).toMatchObject({
      reason: 'not_combinable',
    });
  });
  it('a combinable coupon takes the volume discount share off the eligible lines', () => {
    // 5% volume discount on 20 000: the coupon base shrinks by the same share
    const lines = [
      line({ lineTotalBani: 10_000 }),
      line({ productId: 'p2', lineTotalBani: 10_000 }),
    ];
    expect(run(rule({ targetProductIds: ['p2'] }), lines, { volume: 1000 })).toMatchObject({
      eligibleBani: 9500,
      discountBani: 950,
    });
  });
});
