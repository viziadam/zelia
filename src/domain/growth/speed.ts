/**
 * Speed data from Google (SPEC-GROWTH S6.4 / chapter 7): the Chrome UX Report (field data of real Chrome users, a
 * 28-day window) and PageSpeed Insights (a weekly lab run). Pure parsers and row builders, plus the comparison
 * with the shop's own measurement (S5.7).
 */
import { RUM_METRICS, rateMetric, toUnits, type Rating, type RumMetric } from '@/domain/rum';

export type FormFactor = 'phone' | 'desktop';

/** CrUX metric names → ours. */
const CRUX_METRICS: Record<string, RumMetric> = {
  largest_contentful_paint: 'LCP',
  interaction_to_next_paint: 'INP',
  cumulative_layout_shift: 'CLS',
  first_contentful_paint: 'FCP',
  experimental_time_to_first_byte: 'TTFB',
};

/** p75 of each metric in stored units (ms; CLS in thousandths); metrics the record lacks are left out. */
export type CruxResult = Partial<Record<RumMetric, number>>;

/** Reads a CrUX `queryRecord` response; null when it has no usable metric ("data not found" is a normal answer). */
export function parseCrux(raw: unknown): CruxResult | null {
  const metrics = (raw as { record?: { metrics?: Record<string, unknown> } } | null)?.record
    ?.metrics;
  if (!metrics || typeof metrics !== 'object') return null;
  const out: CruxResult = {};
  for (const [name, metric] of Object.entries(CRUX_METRICS)) {
    const p75 = (metrics[name] as { percentiles?: { p75?: unknown } } | undefined)?.percentiles
      ?.p75;
    const n = typeof p75 === 'string' ? Number(p75) : p75;
    if (typeof n === 'number' && Number.isFinite(n) && n >= 0) out[metric] = toUnits(metric, n);
  }
  return Object.keys(out).length ? out : null;
}

export type PsiResult = {
  /** Lighthouse category scores, 0-100. */
  performance: number;
  accessibility: number | null;
  seo: number | null;
  bestPractices: number | null;
  lcp: number | null;
  tbt: number | null;
  /** Thousandths. */
  cls: number | null;
};

/** Reads a PageSpeed Insights v5 response; null without a performance score. */
export function parsePsi(raw: unknown): PsiResult | null {
  const lh = (raw as { lighthouseResult?: Record<string, unknown> } | null)?.lighthouseResult as
    | {
        categories?: Record<string, { score?: unknown } | undefined>;
        audits?: Record<string, { numericValue?: unknown } | undefined>;
      }
    | undefined;
  const score = (k: string): number | null => {
    const s = lh?.categories?.[k]?.score;
    return typeof s === 'number' && s >= 0 && s <= 1 ? Math.round(s * 100) : null;
  };
  const audit = (k: string): number | null => {
    const v = lh?.audits?.[k]?.numericValue;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  };
  const performance = score('performance');
  if (performance === null) return null;
  const lcp = audit('largest-contentful-paint');
  const tbt = audit('total-blocking-time');
  const cls = audit('cumulative-layout-shift');
  return {
    performance,
    accessibility: score('accessibility'),
    seo: score('seo'),
    bestPractices: score('best-practices'),
    lcp: lcp === null ? null : Math.round(lcp),
    tbt: tbt === null ? null : Math.round(tbt),
    cls: cls === null ? null : Math.round(cls * 1000),
  };
}

export type SpeedRow = {
  source: 'crux' | 'psi';
  metric: string;
  dims: Record<string, string>;
  dimsKey: string;
  value: number;
};

const key = (dims: Record<string, string>) =>
  Object.entries(dims)
    .map(([k, v]) => `${k}=${v}`)
    .join('|');

/** `scope` is `origin` or `url:/path`. */
export function cruxRows(scope: string, formFactor: FormFactor, r: CruxResult): SpeedRow[] {
  const dims = { scope, formFactor };
  return RUM_METRICS.filter((m) => r[m] !== undefined).map((m) => ({
    source: 'crux' as const,
    metric: m,
    dims,
    dimsKey: key(dims),
    value: r[m]!,
  }));
}

export function psiRows(path: string, strategy: 'mobile' | 'desktop', r: PsiResult): SpeedRow[] {
  const dims = { page: path, strategy };
  const entries: [string, number | null][] = [
    ['perf', r.performance],
    ['accessibility', r.accessibility],
    ['seo', r.seo],
    ['bestPractices', r.bestPractices],
    ['lcp', r.lcp],
    ['tbt', r.tbt],
    ['cls', r.cls],
  ];
  return entries
    .filter((e): e is [string, number] => e[1] !== null)
    .map(([metric, value]) => ({
      source: 'psi' as const,
      metric,
      dims,
      dimsKey: key(dims),
      value,
    }));
}

export type SourceComparison = {
  metric: RumMetric;
  /** Natural units (ms; CLS as a number). */
  rum: number | null;
  crux: number | null;
  rumRating: Rating | null;
  cruxRating: Rating | null;
  /** (rum - crux) / crux in percent, rounded; null when either side is missing or crux is zero. */
  deltaPercent: number | null;
};

/** The shop's own p75 next to the Chrome UX Report's, for the Core Web Vitals plus FCP and TTFB. */
export function compareSources(
  rum: Partial<Record<RumMetric, number | null>>,
  crux: CruxResult | null,
): SourceComparison[] {
  return RUM_METRICS.map((metric) => {
    const r = rum[metric] ?? null;
    const cUnits = crux?.[metric];
    const c = cUnits === undefined ? null : metric === 'CLS' ? cUnits / 1000 : cUnits;
    return {
      metric,
      rum: r,
      crux: c,
      rumRating: r === null ? null : rateMetric(metric, r),
      cruxRating: c === null ? null : rateMetric(metric, c),
      deltaPercent: r === null || c === null || c === 0 ? null : Math.round(((r - c) / c) * 100),
    };
  });
}

/** True when the weekly PageSpeed run is due: never run, or the last run is 7 or more days old. */
export const psiDue = (lastRunMs: number | null, now: number): boolean =>
  lastRunMs === null || now - lastRunMs >= 7 * 86_400_000;
