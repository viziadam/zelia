import { describe, expect, it } from 'vitest';
import {
  airlinePageSlug,
  buildAirlinePages,
  fittingProducts,
  largestLimit,
  parseAirlinePageSlug,
} from './airline-pages';

const row = (over: Partial<Parameters<typeof buildAirlinePages>[0][number]> = {}) => ({
  airline: 'Wizz Air',
  bagType: 'cabin',
  maxHeightCm: 55,
  maxWidthCm: 40,
  maxDepthCm: 23,
  maxWeightKg: 10,
  enabled: true,
  position: 0,
  updatedAt: new Date('2026-03-01T00:00:00Z'),
  ...over,
});

describe('buildAirlinePages', () => {
  it('groups rows by airline and keeps the newest update date', () => {
    const pages = buildAirlinePages([
      row(),
      row({
        bagType: 'small',
        maxHeightCm: 40,
        maxWidthCm: 30,
        maxDepthCm: 20,
        maxWeightKg: null,
        position: 1,
        updatedAt: new Date('2026-05-01T00:00:00Z'),
      }),
      row({ airline: 'Ryanair', position: 2 }),
    ]);
    expect(pages.map((p) => p.slug)).toEqual(['wizz-air', 'ryanair']);
    const wizz = pages[0]!;
    expect(wizz.name).toBe('Wizz Air');
    expect(wizz.sizes).toHaveLength(2);
    expect(wizz.updatedAt.toISOString()).toBe('2026-05-01T00:00:00.000Z');
  });
  it('skips disabled rows, blank names and incomplete or non-positive dimensions', () => {
    expect(
      buildAirlinePages([
        row({ enabled: false }),
        row({ airline: '  ' }),
        row({ airline: 'A', maxDepthCm: 0 }),
        row({ airline: 'B', maxWidthCm: Number.NaN }),
        row({ airline: 'C', maxHeightCm: -1 }),
      ]),
    ).toEqual([]);
  });
});

describe('largestLimit', () => {
  it('takes the largest volume; empty gives null', () => {
    const sizes = [
      { bagType: 'small', heightCm: 40, widthCm: 30, depthCm: 20, maxWeightKg: null },
      { bagType: 'cabin', heightCm: 55, widthCm: 40, depthCm: 23, maxWeightKg: 10 },
    ];
    expect(largestLimit(sizes)?.bagType).toBe('cabin');
    expect(largestLimit([])).toBeNull();
  });
});

describe('fittingProducts', () => {
  const limit = { heightCm: 55, widthCm: 40, depthCm: 23, maxWeightKg: 10 };
  const p = (
    id: string,
    h: number | null,
    w: number | null,
    d: number | null,
    kg: number | null,
  ) => ({
    id,
    heightCm: h,
    widthCm: w,
    depthCm: d,
    weightKg: kg,
  });
  it('keeps products that fit (orientation-free), skips unknown sizes and overweight ones', () => {
    const out = fittingProducts(
      [
        p('fits', 54, 39, 22, 3),
        p('rotated', 22, 54, 39, 3),
        p('big', 60, 40, 23, 3),
        p('heavy', 50, 35, 20, 12),
        p('unknown', null, 35, 20, 3),
        p('no-weight', 50, 35, 20, null),
      ],
      limit,
    );
    expect(out.map((x) => x.id)).toEqual(['fits', 'rotated', 'no-weight']);
  });
  it('is empty without a limit', () => {
    expect(fittingProducts([p('a', 1, 1, 1, 1)], null)).toEqual([]);
  });
});

describe('airline page slugs', () => {
  it('uses a language specific prefix and parses it back', () => {
    expect(airlinePageSlug('ro', 'wizz-air')).toBe('bagaj-de-mana-wizz-air');
    expect(airlinePageSlug('hu', 'wizz-air')).toBe('kezipoggyasz-wizz-air');
    expect(airlinePageSlug('en', 'wizz-air')).toBe('cabin-baggage-wizz-air');
    expect(parseAirlinePageSlug('hu', 'kezipoggyasz-wizz-air')).toBe('wizz-air');
    expect(parseAirlinePageSlug('hu', 'bagaj-de-mana-wizz-air')).toBeNull();
    expect(parseAirlinePageSlug('en', 'cabin-baggage-')).toBeNull();
  });
});
