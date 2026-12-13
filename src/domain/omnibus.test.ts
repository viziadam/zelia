import { describe, expect, it } from 'vitest';
import { lowestPriorPrice } from './omnibus';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const now = d('2026-12-11');

describe('lowestPriorPrice', () => {
  it('uses the price in force before the discount', () => {
    const h = [
      { priceBani: 25999, effectiveFrom: d('2026-09-12') },
      { priceBani: 21999, effectiveFrom: d('2026-12-01') },
    ];
    expect(lowestPriorPrice(h, now)).toBe(25999);
  });
  it('takes the lowest price within the 30 days before the change', () => {
    const h = [
      { priceBani: 30000, effectiveFrom: d('2026-08-01') },
      { priceBani: 24000, effectiveFrom: d('2026-11-10') },
      { priceBani: 28000, effectiveFrom: d('2026-11-20') },
      { priceBani: 19999, effectiveFrom: d('2026-12-05') },
    ];
    expect(lowestPriorPrice(h, now)).toBe(24000);
  });
  it('ignores prices older than the window unless still in force at its start', () => {
    const h = [
      { priceBani: 10000, effectiveFrom: d('2026-01-01') }, // in force at window start (Nov 5)
      { priceBani: 20000, effectiveFrom: d('2026-11-20') },
      { priceBani: 15000, effectiveFrom: d('2026-12-05') },
    ];
    expect(lowestPriorPrice(h, now)).toBe(10000);
    const h2 = [
      { priceBani: 5000, effectiveFrom: d('2026-01-01') },
      { priceBani: 20000, effectiveFrom: d('2026-02-01') }, // replaces it long before the window
      { priceBani: 15000, effectiveFrom: d('2026-12-05') },
    ];
    expect(lowestPriorPrice(h2, now)).toBe(20000);
  });
  it('is null without earlier history, and ignores future entries', () => {
    expect(lowestPriorPrice([{ priceBani: 100, effectiveFrom: d('2026-12-01') }], now)).toBeNull();
    expect(lowestPriorPrice([], now)).toBeNull();
    expect(
      lowestPriorPrice(
        [
          { priceBani: 300, effectiveFrom: d('2026-10-01') },
          { priceBani: 100, effectiveFrom: d('2027-01-01') },
        ],
        now,
      ),
    ).toBeNull();
  });
});
