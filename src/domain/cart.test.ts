import { describe, expect, it } from 'vitest';
import { clampQuantity, priceCart, shippingCost, type CartLineInput } from './cart';

const line = (over: Partial<CartLineInput> = {}): CartLineInput => ({
  productId: 'p1',
  quantity: 1,
  unitPriceBani: 10_000,
  compareAtBani: null,
  available: 10,
  ...over,
});
const courier = { priceBani: 1999, freeOverBani: 30_000 };

describe('clampQuantity', () => {
  it('keeps within 1..min(99, available)', () => {
    expect(clampQuantity(3, 10)).toBe(3);
    expect(clampQuantity(50, 10)).toBe(10);
    expect(clampQuantity(500, 1000)).toBe(99);
    expect(clampQuantity(0, 10)).toBe(0);
    expect(clampQuantity(-4, 10)).toBe(0);
    expect(clampQuantity(2, 0)).toBe(0);
  });
  it('truncates fractions and rejects NaN', () => {
    expect(clampQuantity(2.9, 10)).toBe(2);
    expect(clampQuantity(Number.NaN, 10)).toBe(0);
  });
});

describe('shippingCost', () => {
  it('is free at or above the threshold', () => {
    expect(shippingCost(courier, 29_999)).toBe(1999);
    expect(shippingCost(courier, 30_000)).toBe(0);
  });
  it('has no free tier without a threshold, and is zero for an empty cart', () => {
    expect(shippingCost({ priceBani: 1999, freeOverBani: null }, 999_999)).toBe(1999);
    expect(shippingCost(courier, 0)).toBe(0);
  });
});

describe('priceCart', () => {
  it('sums lines in integer bani and adds shipping', () => {
    const t = priceCart(
      [line({ quantity: 2, unitPriceBani: 4999 }), line({ productId: 'p2', unitPriceBani: 1 })],
      courier,
    );
    expect(t.lines[0]!.lineTotalBani).toBe(9998);
    expect(t.subtotalBani).toBe(9999);
    expect(t.itemCount).toBe(3);
    expect(t.shippingBani).toBe(1999);
    expect(t.totalBani).toBe(11_998);
  });

  it('reports savings against the compare-at price', () => {
    const t = priceCart([line({ quantity: 2, unitPriceBani: 8000, compareAtBani: 10_000 })], null);
    expect(t.savingsBani).toBe(4000);
    expect(t.lines[0]!.lineSavingsBani).toBe(4000);
  });

  it('free-shipping progress shows what is missing, then reaches 100%', () => {
    const below = priceCart([line({ unitPriceBani: 22_500 })], courier);
    expect(below.freeShipping).toEqual({
      thresholdBani: 30_000,
      remainingBani: 7500,
      percent: 75,
      reached: false,
    });
    const at = priceCart([line({ unitPriceBani: 30_000 })], courier);
    expect(at.freeShipping).toMatchObject({ remainingBani: 0, percent: 100, reached: true });
    expect(at.shippingBani).toBe(0);
    expect(at.totalBani).toBe(30_000);
  });

  it('has no progress bar without a threshold or without items', () => {
    expect(priceCart([line()], { priceBani: 1999, freeOverBani: null }).freeShipping).toBeNull();
    expect(priceCart([], courier).freeShipping).toBeNull();
    expect(priceCart([], courier).totalBani).toBe(0);
  });

  it('excludes sold-out lines and reduces over-stock quantities, flagging both', () => {
    const t = priceCart(
      [
        line({ productId: 'gone', available: 0, quantity: 2 }),
        line({ productId: 'few', available: 2, quantity: 5, unitPriceBani: 1000 }),
        line({ productId: 'ok', quantity: 1, unitPriceBani: 500 }),
      ],
      null,
    );
    const by = Object.fromEntries(t.lines.map((l) => [l.productId, l]));
    expect(by.gone).toMatchObject({
      issue: 'out_of_stock',
      effectiveQuantity: 0,
      lineTotalBani: 0,
    });
    expect(by.few).toMatchObject({
      issue: 'quantity_reduced',
      effectiveQuantity: 2,
      lineTotalBani: 2000,
    });
    expect(by.ok!.issue).toBeNull();
    expect(t.subtotalBani).toBe(2500);
    expect(t.itemCount).toBe(3);
    expect(t.hasIssues).toBe(true);
  });

  it('rejects non-integer money', () => {
    expect(() => priceCart([line({ unitPriceBani: 10.5 })], null)).toThrow();
  });
});
