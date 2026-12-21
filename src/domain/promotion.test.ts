import { describe, expect, it } from 'vitest';
import { lowestPriorPrice } from './omnibus';
import {
  bestPromotion,
  effectivePriceHistory,
  isActive,
  promoPrice,
  promotionMatches,
  saleState,
  type PromotionRule,
} from './promotion';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const rule = (over: Partial<PromotionRule> = {}): PromotionRule => ({
  id: 'p1',
  type: 'PERCENT',
  value: 2000,
  startsAt: d('2026-12-10'),
  endsAt: d('2026-12-20'),
  showCountdown: true,
  badgeText: null,
  ...over,
});

describe('isActive', () => {
  it('starts at the start (inclusive) and ends at the end (exclusive)', () => {
    const r = rule();
    expect(isActive(r, d('2026-12-09'))).toBe(false);
    expect(isActive(r, d('2026-12-10'))).toBe(true);
    expect(isActive(r, new Date('2026-12-19T23:59:59Z'))).toBe(true);
    expect(isActive(r, d('2026-12-20'))).toBe(false);
  });
  it('has no end when endsAt is null', () => {
    expect(isActive(rule({ endsAt: null }), d('2030-01-01'))).toBe(true);
  });
});

describe('promoPrice', () => {
  it('takes a percentage in basis points off, in whole bani', () => {
    expect(promoPrice(10000, rule({ value: 2000 }))).toBe(8000);
    expect(promoPrice(21999, rule({ value: 1500 }))).toBe(18699); // 18699.15 -> 18699
    expect(promoPrice(9999, rule({ value: 3333 }))).toBe(6666); // 6666.33
  });
  it('uses the fixed sale price only when it is lower', () => {
    expect(promoPrice(10000, rule({ type: 'FIXED_PRICE', value: 7500 }))).toBe(7500);
    expect(promoPrice(10000, rule({ type: 'FIXED_PRICE', value: 10000 }))).toBeNull();
    expect(promoPrice(10000, rule({ type: 'FIXED_PRICE', value: 12000 }))).toBeNull();
    expect(promoPrice(10000, rule({ type: 'FIXED_PRICE', value: 0 }))).toBeNull();
  });
  it('ignores a nonsensical percentage', () => {
    expect(promoPrice(10000, rule({ value: 0 }))).toBeNull();
    expect(promoPrice(10000, rule({ value: 10000 }))).toBeNull();
  });
});

describe('bestPromotion', () => {
  it('picks the active promotion with the lowest price', () => {
    const a = rule({ id: 'a', value: 1000 });
    const b = rule({ id: 'b', value: 3000 });
    const c = rule({ id: 'c', value: 5000, startsAt: d('2027-01-01'), endsAt: null }); // not yet
    const best = bestPromotion(10000, [a, b, c], d('2026-12-12'));
    expect(best?.rule.id).toBe('b');
    expect(best?.priceBani).toBe(7000);
  });
  it('is null when nothing is active or nothing is cheaper', () => {
    expect(bestPromotion(10000, [rule()], d('2026-12-25'))).toBeNull();
    expect(
      bestPromotion(10000, [rule({ type: 'FIXED_PRICE', value: 11000 })], d('2026-12-12')),
    ).toBeNull();
  });
});

describe('saleState', () => {
  const now = d('2026-12-12');
  it('shows the regular price as the struck-through price during a promotion', () => {
    const s = saleState({ priceBani: 10000, compareAtBani: null, rules: [rule()], now });
    expect(s).toMatchObject({ priceBani: 8000, compareAtBani: 10000, promotionId: 'p1' });
    expect(s.countdownEndsAt).toEqual(d('2026-12-20'));
  });
  it('keeps the higher manual old price', () => {
    const s = saleState({ priceBani: 10000, compareAtBani: 12000, rules: [rule()], now });
    expect(s).toMatchObject({ priceBani: 8000, compareAtBani: 12000 });
  });
  it('hides the countdown when switched off or when there is no end', () => {
    expect(
      saleState({
        priceBani: 10000,
        compareAtBani: null,
        rules: [rule({ showCountdown: false })],
        now,
      }).countdownEndsAt,
    ).toBeNull();
    expect(
      saleState({ priceBani: 10000, compareAtBani: null, rules: [rule({ endsAt: null })], now })
        .countdownEndsAt,
    ).toBeNull();
  });
  it('is unchanged without an active promotion', () => {
    expect(
      saleState({ priceBani: 10000, compareAtBani: 12000, rules: [rule()], now: d('2026-12-25') }),
    ).toEqual({
      priceBani: 10000,
      compareAtBani: 12000,
      promotionId: null,
      badgeText: null,
      countdownEndsAt: null,
      endsAt: null,
    });
  });
  it('reports the end of the winning promotion even without a countdown', () => {
    const s = saleState({
      priceBani: 10000,
      compareAtBani: null,
      rules: [rule({ endsAt: d('2026-12-31'), showCountdown: false })],
      now: d('2026-12-20'),
    });
    expect(s.countdownEndsAt).toBeNull();
    expect(s.endsAt).toEqual(d('2026-12-31'));
  });
  it('returns the badge text of the winning promotion', () => {
    const s = saleState({
      priceBani: 10000,
      compareAtBani: null,
      rules: [rule({ badgeText: 'Black Friday' })],
      now,
    });
    expect(s.badgeText).toBe('Black Friday');
  });
});

describe('promotionMatches', () => {
  const ctx = { productId: 'prod', categoryIds: ['cat-bags', 'cat-all'], variantGroupCode: 'LINA' };
  it('matches by product, category (incl. ancestors passed in) or variant group', () => {
    expect(promotionMatches([{ productId: 'prod' }], ctx)).toBe(true);
    expect(promotionMatches([{ categoryId: 'cat-all' }], ctx)).toBe(true);
    expect(promotionMatches([{ variantGroupCode: 'LINA' }], ctx)).toBe(true);
    expect(
      promotionMatches([{ productId: 'x' }, { categoryId: 'y' }, { variantGroupCode: 'Z' }], ctx),
    ).toBe(false);
  });
  it('a promotion without targets matches nothing', () => {
    expect(promotionMatches([], ctx)).toBe(false);
  });
});

describe('effectivePriceHistory (Omnibus with promotions)', () => {
  const base = [{ priceBani: 10000, effectiveFrom: d('2026-11-01') }];
  it('adds the promotion window to the price history', () => {
    const h = effectivePriceHistory(base, [rule()], d('2026-12-12'));
    expect(h).toEqual([
      { priceBani: 10000, effectiveFrom: d('2026-11-01') },
      { priceBani: 8000, effectiveFrom: d('2026-12-10') },
    ]);
    expect(lowestPriorPrice(h, d('2026-12-12'))).toBe(10000);
  });
  it('returns to the regular price when the promotion ends', () => {
    const h = effectivePriceHistory(base, [rule()], d('2026-12-25'));
    expect(h.map((p) => p.priceBani)).toEqual([10000, 8000, 10000]);
  });
  it('takes a base price change during the promotion into account', () => {
    const h = effectivePriceHistory(
      [...base, { priceBani: 12000, effectiveFrom: d('2026-12-15') }],
      [rule()],
      d('2026-12-16'),
    );
    expect(h.map((p) => p.priceBani)).toEqual([10000, 8000, 9600]);
  });
  it('merges back-to-back promotions with the same price into one reduction', () => {
    const a = rule({ id: 'a', startsAt: d('2026-12-01'), endsAt: d('2026-12-10') });
    const b = rule({ id: 'b', startsAt: d('2026-12-10'), endsAt: d('2026-12-20') });
    const h = effectivePriceHistory(base, [a, b], d('2026-12-12'));
    expect(h).toEqual([
      { priceBani: 10000, effectiveFrom: d('2026-11-01') },
      { priceBani: 8000, effectiveFrom: d('2026-12-01') },
    ]);
  });
  it('compares with the lowest price of the 30 days before the reduction, not the raised price', () => {
    // 10000 for a month, raised to 15000 five days before the promotion (-20% = 12000): the reference is 10000
    const h = effectivePriceHistory(
      [
        { priceBani: 10000, effectiveFrom: d('2026-10-01') },
        { priceBani: 15000, effectiveFrom: d('2026-12-05') },
      ],
      [rule()],
      d('2026-12-12'),
    );
    expect(lowestPriorPrice(h, d('2026-12-12'))).toBe(10000);
  });
  it('is empty without a base history', () => {
    expect(effectivePriceHistory([], [rule()], d('2026-12-12'))).toEqual([]);
  });
});
