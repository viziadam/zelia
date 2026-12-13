import { describe, expect, it } from 'vitest';
import { discountPercent, formatMoney } from './money';

describe('formatMoney', () => {
  it('formats per locale (design-terv: 1.249,99 lei)', () => {
    expect(formatMoney(124999, 'ro')).toBe('1.249,99 lei');
    expect(formatMoney(124999, 'hu')).toBe('1 249,99 lej');
    expect(formatMoney(124999, 'en')).toBe('RON 1,249.99');
  });
  it('handles small, round and large amounts', () => {
    expect(formatMoney(5, 'ro')).toBe('0,05 lei');
    expect(formatMoney(34999, 'ro')).toBe('349,99 lei');
    expect(formatMoney(100000, 'en')).toBe('RON 1,000.00');
    expect(formatMoney(123456789, 'ro')).toBe('1.234.567,89 lei');
    expect(formatMoney(0, 'hu')).toBe('0,00 lej');
  });
  it('formats negatives (discount lines)', () => {
    expect(formatMoney(-2280, 'ro')).toBe('-22,80 lei');
  });
  it('rejects floats', () => {
    expect(() => formatMoney(10.5, 'ro')).toThrow();
  });
});

describe('discountPercent', () => {
  it('rounds to whole percent', () => {
    expect(discountPercent(25999, 21999)).toBe(15);
    expect(discountPercent(39999, 34999)).toBe(13);
  });
  it('is 0 without a real discount', () => {
    expect(discountPercent(10000, 10000)).toBe(0);
    expect(discountPercent(10000, 12000)).toBe(0);
    expect(discountPercent(0, 0)).toBe(0);
  });
});
