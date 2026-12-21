import { describe, expect, it } from 'vitest';
import { compareSources, cruxRows, parseCrux, parsePsi, psiDue, psiRows } from './speed';

const crux = {
  record: {
    metrics: {
      largest_contentful_paint: { percentiles: { p75: 2345 } },
      interaction_to_next_paint: { percentiles: { p75: 180 } },
      cumulative_layout_shift: { percentiles: { p75: '0.05' } },
      first_contentful_paint: { percentiles: { p75: 1500 } },
      experimental_time_to_first_byte: { percentiles: { p75: 620 } },
      round_trip_time: { percentiles: { p75: 90 } },
    },
  },
};

describe('parseCrux', () => {
  it('reads the p75 values in stored units (CLS in thousandths)', () => {
    expect(parseCrux(crux)).toEqual({ LCP: 2345, INP: 180, CLS: 50, FCP: 1500, TTFB: 620 });
  });
  it('leaves out missing metrics and returns null without any', () => {
    expect(
      parseCrux({
        record: { metrics: { largest_contentful_paint: { percentiles: { p75: 3000 } } } },
      }),
    ).toEqual({ LCP: 3000 });
    expect(
      parseCrux({ error: { code: 404, message: 'chrome ux report data not found' } }),
    ).toBeNull();
    expect(parseCrux({ record: { metrics: {} } })).toBeNull();
    expect(parseCrux(null)).toBeNull();
    expect(
      parseCrux({
        record: { metrics: { largest_contentful_paint: { percentiles: { p75: 'x' } } } },
      }),
    ).toBeNull();
  });
});

describe('parsePsi', () => {
  const psi = {
    lighthouseResult: {
      categories: {
        performance: { score: 0.934 },
        accessibility: { score: 1 },
        seo: { score: 0.92 },
        'best-practices': { score: 0.96 },
      },
      audits: {
        'largest-contentful-paint': { numericValue: 2512.7 },
        'total-blocking-time': { numericValue: 89.4 },
        'cumulative-layout-shift': { numericValue: 0.0123 },
      },
    },
  };
  it('reads scores as 0-100 and the lab metrics as integers', () => {
    expect(parsePsi(psi)).toEqual({
      performance: 93,
      accessibility: 100,
      seo: 92,
      bestPractices: 96,
      lcp: 2513,
      tbt: 89,
      cls: 12,
    });
  });
  it('needs a performance score', () => {
    expect(parsePsi({ lighthouseResult: { categories: {} } })).toBeNull();
    expect(parsePsi({})).toBeNull();
  });
});

describe('row builders', () => {
  it('builds CrUX rows with a canonical key', () => {
    const rows = cruxRows('origin', 'phone', { LCP: 2345, CLS: 50 });
    expect(rows).toEqual([
      {
        source: 'crux',
        metric: 'LCP',
        dims: { scope: 'origin', formFactor: 'phone' },
        dimsKey: 'scope=origin|formFactor=phone',
        value: 2345,
      },
      {
        source: 'crux',
        metric: 'CLS',
        dims: { scope: 'origin', formFactor: 'phone' },
        dimsKey: 'scope=origin|formFactor=phone',
        value: 50,
      },
    ]);
  });
  it('builds PSI rows and skips missing numbers', () => {
    const rows = psiRows('/', 'mobile', {
      performance: 93,
      accessibility: null,
      seo: 92,
      bestPractices: null,
      lcp: 2500,
      tbt: null,
      cls: 12,
    });
    expect(rows.map((r) => r.metric)).toEqual(['perf', 'seo', 'lcp', 'cls']);
    expect(rows[0]!.dimsKey).toBe('page=/|strategy=mobile');
  });
});

describe('compareSources', () => {
  it('puts the own p75 next to the Chrome UX Report with the difference and ratings', () => {
    const c = compareSources(
      { LCP: 2000, INP: 250, CLS: 0.05, FCP: null, TTFB: 600 },
      { LCP: 2500, INP: 200, CLS: 50, TTFB: 0 },
    );
    const by = Object.fromEntries(c.map((x) => [x.metric, x]));
    expect(by.LCP).toMatchObject({
      rum: 2000,
      crux: 2500,
      deltaPercent: -20,
      rumRating: 'good',
      cruxRating: 'good',
    });
    expect(by.INP).toMatchObject({
      deltaPercent: 25,
      rumRating: 'needs-improvement',
      cruxRating: 'good',
    });
    expect(by.CLS).toMatchObject({ crux: 0.05, deltaPercent: 0 });
    expect(by.FCP).toMatchObject({ rum: null, crux: null, deltaPercent: null });
    expect(by.TTFB!.deltaPercent).toBeNull(); // crux 0: no percentage
  });
  it('works without CrUX data', () => {
    const c = compareSources({ LCP: 2000 }, null);
    expect(c[0]).toMatchObject({ rum: 2000, crux: null, cruxRating: null, deltaPercent: null });
  });
});

describe('psiDue', () => {
  it('is due when never run or a week old', () => {
    const day = 86_400_000;
    expect(psiDue(null, 0)).toBe(true);
    expect(psiDue(0, 6 * day)).toBe(false);
    expect(psiDue(0, 7 * day)).toBe(true);
  });
});
