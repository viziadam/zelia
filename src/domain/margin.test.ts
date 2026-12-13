import { describe, expect, it } from 'vitest';
import {
  costBani,
  marginPercent,
  marginWarning,
  priceFromMargin,
  roundPrice,
  toRateMicro,
} from './margin';

describe('toRateMicro', () => {
  it('turns RON per HUF into an integer of micro-RON', () => {
    expect(toRateMicro(0.0128)).toBe(12800);
    expect(toRateMicro(1 / 78)).toBe(12821);
  });
  it('rejects non-positive or non-finite rates', () => {
    expect(() => toRateMicro(0)).toThrow();
    expect(() => toRateMicro(Number.NaN)).toThrow();
  });
});

describe('costBani', () => {
  it('converts forints to bani with integer maths', () => {
    // 10 000 HUF * 0.0128 RON = 128 RON = 12 800 bani
    expect(costBani(10_000, 12_800)).toBe(12_800);
    expect(costBani(7_990, 12_800)).toBe(10_227); // 102.2720 RON, rounded to the ban
  });
  it('is null without a supplier price', () => {
    expect(costBani(null, 12_800)).toBeNull();
    expect(costBani(0, 12_800)).toBeNull();
  });
});

describe('roundPrice', () => {
  it('ends in ,99 by rounding up to the next whole leu minus one ban', () => {
    expect(roundPrice(12_345, '99')).toBe(12_399);
    expect(roundPrice(12_300, '99')).toBe(12_399);
    expect(roundPrice(12_399, '99')).toBe(12_399);
    expect(roundPrice(12_400, '99')).toBe(12_499);
  });
  it('rounds to whole lei', () => {
    expect(roundPrice(12_345, '00')).toBe(12_400);
    expect(roundPrice(12_300, '00')).toBe(12_300);
  });
  it('leaves the price alone when rounding is off', () => {
    expect(roundPrice(12_345, 'none')).toBe(12_345);
  });
});

describe('priceFromMargin', () => {
  it('adds the margin on the cost and rounds', () => {
    // cost 100,00 lei, 45 % margin on the selling price → price = cost / (1 - 0.45) = 181,82 → ,99
    expect(priceFromMargin(10_000, 45, '99')).toBe(18_199);
  });
  it('is null for a missing cost or an impossible margin', () => {
    expect(priceFromMargin(null, 45, '99')).toBeNull();
    expect(priceFromMargin(10_000, 100, '99')).toBeNull();
    expect(priceFromMargin(10_000, -5, '99')).toBeNull();
  });
});

describe('marginPercent', () => {
  it('is the share of the selling price that is margin, one decimal', () => {
    expect(marginPercent(18_199, 10_000)).toBe(45.1);
    expect(marginPercent(10_000, 10_000)).toBe(0);
    expect(marginPercent(8_000, 10_000)).toBe(-25);
  });
  it('is null without a cost or a price', () => {
    expect(marginPercent(18_199, null)).toBeNull();
    expect(marginPercent(0, 10_000)).toBeNull();
  });
});

describe('marginWarning', () => {
  it('warns below the minimum margin and for losses', () => {
    expect(marginWarning(25, 20)).toBeNull();
    expect(marginWarning(20, 20)).toBeNull();
    expect(marginWarning(15, 20)).toBe('below_minimum');
    expect(marginWarning(-3, 20)).toBe('loss');
    expect(marginWarning(null, 20)).toBeNull();
  });
});
