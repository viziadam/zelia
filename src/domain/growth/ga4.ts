/**
 * Google Analytics 4 data (SPEC-GROWTH S6.3 / chapter 7): turning `runReport` rows into daily metric rows and
 * planning the date range. The shop's own orders stay the source of truth for revenue; GA4 supplies the
 * traffic and the channel shares. Pure functions.
 */
import { channelFromGa4Group, type Channel } from './attribution';
import { addDays, dayString, localeFromPath, type GscLocale } from './gsc';

export const GA4_BACKFILL_DAYS = 90;
export const GA4_OVERLAP_DAYS = 3;
export const GA4_ROW_LIMIT = 100_000;

/** The report's dimensions and metrics, in the order the response values come back. */
export const GA4_DIMENSIONS = ['date', 'sessionDefaultChannelGroup', 'landingPage'] as const;
export const GA4_API_METRICS = [
  'sessions',
  'totalUsers',
  'engagedSessions',
  'ecommercePurchases',
  'purchaseRevenue',
] as const;
/** The names stored in `MetricDaily.metric` for the same five numbers. */
export const GA4_STORED_METRICS = [
  'sessions',
  'users',
  'engagedSessions',
  'purchases',
  'revenueBani',
] as const;
export type Ga4Metric = (typeof GA4_STORED_METRICS)[number];

export type Ga4ApiRow = {
  dimensionValues?: { value?: unknown }[];
  metricValues?: { value?: unknown }[];
};

export type MetricRow = {
  date: string;
  metric: Ga4Metric;
  dims: { channel: Channel; landing: string };
  dimsKey: string;
  locale: GscLocale | null;
  /** An integer: counts, or bani for revenue. */
  value: number;
};

/** "1234.56" → 123456 without going through floating point; null for anything else. */
export function decimalToBani(s: string): number | null {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) return null;
  const frac = (m[3] ?? '').padEnd(3, '0');
  let bani = Number(m[2]) * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) bani += 1;
  return m[1] ? -bani : bani;
}

const gaDate = /^(\d{4})(\d{2})(\d{2})$/;

/**
 * Reads the report rows. Rows are summed per day, channel and landing page (two GA4 groups can map to one
 * of our channels). Unreadable rows are skipped.
 */
export function normalizeGa4Rows(raw: readonly Ga4ApiRow[]): MetricRow[] {
  const sums = new Map<string, MetricRow>();
  for (const r of raw) {
    const d = r.dimensionValues?.map((v) => v.value);
    const m = r.metricValues?.map((v) => v.value);
    if (!d || d.length !== 3 || !m || m.length !== GA4_API_METRICS.length) continue;
    const dm = typeof d[0] === 'string' ? gaDate.exec(d[0]) : null;
    if (!dm || typeof d[1] !== 'string' || typeof d[2] !== 'string') continue;
    const date = `${dm[1]}-${dm[2]}-${dm[3]}`;
    const channel = channelFromGa4Group(d[1]);
    const landing = d[2].length > 300 ? d[2].slice(0, 300) : d[2];
    const values: (number | null)[] = m.map((v, i) => {
      if (typeof v !== 'string') return null;
      if (i === 4) return decimalToBani(v);
      return /^\d+$/.test(v) ? Number(v) : null;
    });
    if (values.some((v) => v === null)) continue;
    const dimsKey = `channel=${channel}|landing=${landing}`;
    const locale = landing.startsWith('/') ? localeFromPath(landing) : null;
    GA4_STORED_METRICS.forEach((metric, i) => {
      const key = `${date}|${metric}|${dimsKey}`;
      const cur = sums.get(key);
      if (cur) cur.value += values[i]!;
      else
        sums.set(key, {
          date,
          metric,
          dims: { channel, landing },
          dimsKey,
          locale,
          value: values[i]!,
        });
    });
  }
  return [...sums.values()];
}

/** The date range of a run: the whole backfill without a cursor, otherwise the last 3 days again plus new ones. */
export function ga4Range(a: {
  now: Date;
  cursor: string | null;
  backfillDays?: number;
  overlapDays?: number;
}): { start: string; end: string } | null {
  const end = addDays(dayString(a.now), -1);
  const earliest = addDays(end, -((a.backfillDays ?? GA4_BACKFILL_DAYS) - 1));
  let start = a.cursor ? addDays(a.cursor, -((a.overlapDays ?? GA4_OVERLAP_DAYS) - 1)) : earliest;
  if (start < earliest) start = earliest;
  return start > end ? null : { start, end };
}
