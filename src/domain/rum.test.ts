import { describe, expect, it } from 'vitest';
import {
  BUCKET_EDGES,
  bucketIndex,
  fromUnits,
  p75FromBuckets,
  pageTypeOf,
  rateMetric,
  toUnits,
  validateRumPayload,
} from './rum';

describe('units and buckets', () => {
  it('stores CLS in thousandths and everything else in whole milliseconds', () => {
    expect(toUnits('CLS', 0.1234)).toBe(123);
    expect(fromUnits('CLS', 123)).toBeCloseTo(0.123);
    expect(toUnits('LCP', 2345.6)).toBe(2346);
    expect(fromUnits('LCP', 2346)).toBe(2346);
  });
  it('puts a value into the bucket of the edges it has passed', () => {
    const e = BUCKET_EDGES.LCP;
    expect(bucketIndex('LCP', 0)).toBe(0);
    expect(bucketIndex('LCP', e[0]! - 1)).toBe(0);
    expect(bucketIndex('LCP', e[0]!)).toBe(1);
    expect(bucketIndex('LCP', e.at(-1)! + 5000)).toBe(e.length);
  });
});

describe('p75FromBuckets', () => {
  it('is null without samples', () => {
    expect(p75FromBuckets('LCP', [])).toBeNull();
    expect(p75FromBuckets('LCP', [{ bucket: 2, count: 0 }])).toBeNull();
  });
  it('lands inside the bucket that holds the 75th percentile, interpolated', () => {
    const e = BUCKET_EDGES.LCP; // [500, 1000, 1500, 2000, 2500, ...]
    // 100 samples: 50 below 500 ms, 50 in [500, 1000): 75th percentile = halfway through the second bucket
    const p = p75FromBuckets('LCP', [
      { bucket: 0, count: 50 },
      { bucket: 1, count: 50 },
    ]);
    expect(p).toBeCloseTo(750, 5);
    expect(p).toBeGreaterThanOrEqual(e[0]!);
    expect(p).toBeLessThanOrEqual(e[1]!);
  });
  it('ignores bucket order and sums repeated buckets', () => {
    const a = p75FromBuckets('INP', [
      { bucket: 3, count: 10 },
      { bucket: 1, count: 30 },
      { bucket: 1, count: 20 },
    ]);
    const b = p75FromBuckets('INP', [
      { bucket: 1, count: 50 },
      { bucket: 3, count: 10 },
    ]);
    expect(a).toBe(b);
  });
  it('reports the lower edge for the open last bucket', () => {
    const e = BUCKET_EDGES.LCP;
    expect(p75FromBuckets('LCP', [{ bucket: e.length, count: 10 }])).toBe(e.at(-1));
  });
  it('returns CLS in its natural unit', () => {
    const p = p75FromBuckets('CLS', [{ bucket: 0, count: 10 }]);
    expect(p).toBeGreaterThan(0);
    expect(p).toBeLessThan(0.02);
  });
});

describe('rateMetric', () => {
  it('uses the Core Web Vitals thresholds', () => {
    expect(rateMetric('LCP', 2400)).toBe('good');
    expect(rateMetric('LCP', 3000)).toBe('needs-improvement');
    expect(rateMetric('LCP', 4500)).toBe('poor');
    expect(rateMetric('INP', 150)).toBe('good');
    expect(rateMetric('CLS', 0.05)).toBe('good');
    expect(rateMetric('CLS', 0.3)).toBe('poor');
  });
});

describe('pageTypeOf', () => {
  it.each([
    ['/', 'home'],
    ['/hu', 'home'],
    ['/en/', 'home'],
    ['/p/troler-s', 'product'],
    ['/hu/p/troler-s', 'product'],
    ['/genti', 'category'],
    ['/hu/taskak/valltaskak', 'category'],
    ['/promotii', 'category'],
    ['/ghiduri/cum-alegi', 'guide'],
    ['/hu/utmutatok/x', 'guide'],
    ['/en/guides', 'guide'],
    ['/pagini/contact', 'page'],
    ['/oldalak/kapcsolat', 'page'],
    ['/cos', 'cart'],
    ['/en/cart', 'cart'],
    ['/finalizare-comanda', 'checkout'],
    ['/hu/penztar', 'checkout'],
    ['/cautare?q=x', 'search'],
    ['/hu/fiok/rendelesek', 'account'],
    ['/comanda/abc/confirmare', 'other'],
  ])('%s is %s', (path, type) => {
    expect(pageTypeOf(path)).toBe(type);
  });
});

describe('validateRumPayload', () => {
  const ok = { path: '/p/x', device: 'mobile', metrics: [{ name: 'LCP', value: 1800.4 }] };
  it('accepts a well-formed beacon and classifies the page', () => {
    expect(validateRumPayload(ok)).toEqual({
      pageType: 'product',
      device: 'mobile',
      metrics: [{ metric: 'LCP', units: 1800 }],
    });
  });
  it('drops unknown metrics and impossible values, but keeps the valid ones', () => {
    const r = validateRumPayload({
      ...ok,
      metrics: [
        { name: 'LCP', value: -5 },
        { name: 'XYZ', value: 10 },
        { name: 'INP', value: Number.NaN },
        { name: 'CLS', value: 0.05 },
        { name: 'TTFB', value: 1e9 },
      ],
    });
    expect(r?.metrics).toEqual([{ metric: 'CLS', units: 50 }]);
  });
  it('rejects anything that is not the expected shape', () => {
    for (const bad of [
      null,
      'x',
      5,
      {},
      { ...ok, metrics: [] },
      { ...ok, metrics: 'LCP' },
      { ...ok, path: 5 },
      { ...ok, device: 'tv' },
    ])
      expect(validateRumPayload(bad)).toBeNull();
  });
  it('caps the number of metrics per beacon', () => {
    const many = Array.from({ length: 20 }, () => ({ name: 'LCP', value: 100 }));
    expect(validateRumPayload({ ...ok, metrics: many })?.metrics.length).toBeLessThanOrEqual(6);
  });
});
