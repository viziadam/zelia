import { describe, expect, it } from 'vitest';
import { availableQuantity, stockStatus } from './stock';

describe('availableQuantity', () => {
  it('subtracts the buffer', () => expect(availableQuantity(10, 2)).toBe(8));
  it('never goes negative', () => {
    expect(availableQuantity(1, 5)).toBe(0);
    expect(availableQuantity(-3, 0)).toBe(0);
  });
  it('ignores a negative buffer', () => expect(availableQuantity(4, -2)).toBe(4));
});

describe('stockStatus', () => {
  it('out of stock at zero', () => expect(stockStatus(0)).toBe('out_of_stock'));
  it('limited up to the threshold', () => {
    expect(stockStatus(1)).toBe('limited');
    expect(stockStatus(3)).toBe('limited');
  });
  it('in stock above the threshold', () => expect(stockStatus(4)).toBe('in_stock'));
  it('honours a custom threshold', () => expect(stockStatus(5, 5)).toBe('limited'));
});
