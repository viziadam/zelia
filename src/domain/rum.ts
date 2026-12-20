/**
 * Real-user monitoring (SPEC-GROWTH S5.7): what the browser reports, how it is validated, bucketed and
 * summarised as a 75th percentile. Pure functions; no personal data is ever part of a sample.
 */

export const RUM_METRICS = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'] as const;
export type RumMetric = (typeof RUM_METRICS)[number];
export const RUM_PAGE_TYPES = [
  'home',
  'category',
  'product',
  'guide',
  'page',
  'cart',
  'checkout',
  'search',
  'account',
  'other',
] as const;
export type RumPageType = (typeof RUM_PAGE_TYPES)[number];
export const RUM_DEVICES = ['mobile', 'desktop'] as const;
export type RumDevice = (typeof RUM_DEVICES)[number];

/** Integer units: milliseconds, except CLS which is stored in thousandths. */
export const toUnits = (metric: RumMetric, value: number): number =>
  Math.round(metric === 'CLS' ? value * 1000 : value);
export const fromUnits = (metric: RumMetric, units: number): number =>
  metric === 'CLS' ? units / 1000 : units;

/** Upper edges of the histogram buckets (in stored units); the last bucket is open-ended. */
export const BUCKET_EDGES: Record<RumMetric, readonly number[]> = {
  LCP: [500, 1000, 1500, 2000, 2500, 3000, 4000, 6000, 10000],
  INP: [50, 100, 200, 300, 500, 1000],
  CLS: [10, 25, 50, 100, 150, 250, 500],
  FCP: [500, 1000, 1500, 1800, 2500, 3000, 5000],
  TTFB: [200, 400, 600, 800, 1200, 1800, 3000],
};

export function bucketIndex(metric: RumMetric, units: number): number {
  const edges = BUCKET_EDGES[metric];
  let i = 0;
  while (i < edges.length && units >= edges[i]!) i += 1;
  return i;
}

/** 75th percentile (natural unit) from histogram counts; null without samples. Interpolated inside the bucket. */
export function p75FromBuckets(
  metric: RumMetric,
  buckets: readonly { bucket: number; count: number }[],
): number | null {
  const edges = BUCKET_EDGES[metric];
  const counts = new Array<number>(edges.length + 1).fill(0);
  for (const b of buckets) {
    if (Number.isInteger(b.bucket) && b.bucket >= 0 && b.bucket < counts.length && b.count > 0)
      counts[b.bucket]! += b.count;
  }
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const target = total * 0.75;
  let seen = 0;
  for (let i = 0; i < counts.length; i += 1) {
    const c = counts[i]!;
    if (c > 0 && seen + c >= target) {
      const lo = i === 0 ? 0 : edges[i - 1]!;
      if (i === edges.length) return fromUnits(metric, lo); // open bucket: only the lower edge is known
      const hi = edges[i]!;
      return fromUnits(metric, lo + ((target - seen) / c) * (hi - lo));
    }
    seen += c;
  }
  return null;
}

export type Rating = 'good' | 'needs-improvement' | 'poor';
const THRESHOLDS: Record<RumMetric, [number, number]> = {
  LCP: [2500, 4000],
  INP: [200, 500],
  CLS: [0.1, 0.25],
  FCP: [1800, 3000],
  TTFB: [800, 1800],
};

/** Core Web Vitals ratings for a value in its natural unit. */
export function rateMetric(metric: RumMetric, value: number): Rating {
  const [good, poor] = THRESHOLDS[metric];
  return value <= good ? 'good' : value <= poor ? 'needs-improvement' : 'poor';
}

const SEGMENTS: Record<string, RumPageType> = {
  p: 'product',
  ghiduri: 'guide',
  utmutatok: 'guide',
  guides: 'guide',
  pagini: 'page',
  oldalak: 'page',
  pages: 'page',
  cos: 'cart',
  kosar: 'cart',
  cart: 'cart',
  'finalizare-comanda': 'checkout',
  penztar: 'checkout',
  checkout: 'checkout',
  cautare: 'search',
  kereses: 'search',
  search: 'search',
  cont: 'account',
  fiok: 'account',
  account: 'account',
  comanda: 'other',
  rendeles: 'other',
  order: 'other',
  newsletter: 'other',
  hirlevel: 'other',
  recenzie: 'other',
  ertekeles: 'other',
  review: 'other',
};

/** Page type from a localized path: unknown first segments are category pages (slugs are data). */
export function pageTypeOf(rawPath: string): RumPageType {
  const path = rawPath.split(/[?#]/)[0] ?? '';
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'hu' || parts[0] === 'en') parts.shift();
  if (parts.length === 0) return 'home';
  return SEGMENTS[parts[0]!.toLowerCase()] ?? 'category';
}

const MAX_VALUE: Record<RumMetric, number> = {
  LCP: 120_000,
  INP: 60_000,
  CLS: 20,
  FCP: 120_000,
  TTFB: 120_000,
};
const MAX_METRICS_PER_BEACON = 6;

export type RumSample = {
  pageType: RumPageType;
  device: RumDevice;
  metrics: { metric: RumMetric; units: number }[];
};

/** Validates a beacon body; unusable metrics are dropped, a body without any is rejected (null). */
export function validateRumPayload(body: unknown): RumSample | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.path !== 'string' || b.path.length > 500) return null;
  if (!RUM_DEVICES.includes(b.device as RumDevice)) return null;
  if (!Array.isArray(b.metrics)) return null;
  const metrics: RumSample['metrics'] = [];
  for (const m of b.metrics.slice(0, MAX_METRICS_PER_BEACON)) {
    if (!m || typeof m !== 'object') continue;
    const { name, value } = m as Record<string, unknown>;
    if (!RUM_METRICS.includes(name as RumMetric)) continue;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) continue;
    const metric = name as RumMetric;
    if (value > MAX_VALUE[metric]) continue;
    metrics.push({ metric, units: toUnits(metric, value) });
  }
  if (metrics.length === 0) return null;
  return { pageType: pageTypeOf(b.path), device: b.device as RumDevice, metrics };
}
