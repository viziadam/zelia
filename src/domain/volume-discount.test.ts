import { describe, expect, it } from 'vitest';
import { nextTier, validateTierForm, volumeDiscount, type VolumeTier } from './volume-discount';

const tiers: VolumeTier[] = [
  { minCartBani: 40_000, percentBps: 400, enabled: true },
  { minCartBani: 30_000, percentBps: 300, enabled: true },
  { minCartBani: 50_000, percentBps: 600, enabled: true },
];

describe('volumeDiscount', () => {
  it('gives nothing below the first tier', () => {
    expect(volumeDiscount(29_999, tiers)).toEqual({ tier: null, discountBani: 0 });
    expect(volumeDiscount(0, tiers).discountBani).toBe(0);
  });
  it('a tier starts exactly at its threshold and the highest reached tier wins', () => {
    expect(volumeDiscount(30_000, tiers).discountBani).toBe(900);
    expect(volumeDiscount(39_999, tiers).tier?.percentBps).toBe(300);
    expect(volumeDiscount(40_000, tiers).tier?.percentBps).toBe(400);
    expect(volumeDiscount(123_456, tiers)).toMatchObject({
      tier: { percentBps: 600 },
      discountBani: 7407,
    });
  });
  it('ignores disabled tiers', () => {
    const off = tiers.map((t) => ({ ...t, enabled: t.percentBps !== 600 }));
    expect(volumeDiscount(60_000, off).tier?.percentBps).toBe(400);
    expect(
      volumeDiscount(
        60_000,
        tiers.map((t) => ({ ...t, enabled: false })),
      ).discountBani,
    ).toBe(0);
  });
  it('rounds to a whole ban', () => {
    expect(volumeDiscount(30_001, tiers).discountBani).toBe(900);
    expect(volumeDiscount(33_333, tiers).discountBani).toBe(1000);
  });
});

describe('nextTier', () => {
  it('names the next threshold and what is missing', () => {
    expect(nextTier(25_000, tiers)).toMatchObject({
      tier: { minCartBani: 30_000 },
      remainingBani: 5000,
    });
    expect(nextTier(30_000, tiers)).toMatchObject({
      tier: { minCartBani: 40_000 },
      remainingBani: 10_000,
    });
  });
  it('is null at the top tier or without tiers', () => {
    expect(nextTier(50_000, tiers)).toBeNull();
    expect(nextTier(1, [])).toBeNull();
  });
});

describe('validateTierForm', () => {
  const row = (minCart: string, percent: string, enabled = true) => ({ minCart, percent, enabled });
  it('parses lei and percent, drops blank rows and sorts by threshold', () => {
    const r = validateTierForm([row('400', '4'), row('', ''), row('300,50', '3,5', false)]);
    expect(r).toEqual({
      ok: true,
      tiers: [
        { minCartBani: 30_050, percentBps: 350, enabled: false },
        { minCartBani: 40_000, percentBps: 400, enabled: true },
      ],
    });
  });
  it('reports errors per row', () => {
    const r = validateTierForm([row('x', '4'), row('300', '0'), row('', '5'), row('100', '60')]);
    expect(r).toMatchObject({
      ok: false,
      rowErrors: [
        { minCart: 'invalid' },
        { percent: 'out_of_range' },
        { minCart: 'required' },
        { percent: 'out_of_range' },
      ],
    });
  });
  it('refuses duplicate thresholds and too many rows', () => {
    expect(validateTierForm([row('300', '3'), row('300', '4')])).toMatchObject({
      ok: false,
      code: 'duplicate',
    });
    const many = Array.from({ length: 11 }, (_, i) => row(String(100 + i), '1'));
    expect(validateTierForm(many)).toMatchObject({ ok: false, code: 'too_many' });
  });
  it('an empty form clears all tiers', () => {
    expect(validateTierForm([])).toEqual({ ok: true, tiers: [] });
  });
});
