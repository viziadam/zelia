/**
 * Search Console data (SPEC-GROWTH S6.2 / chapter 7): turning API rows into stored rows and planning which
 * days to fetch. Pure functions; the collector and the adapter live in `src/server`.
 */

/** 16 months of history on the first run. */
export const GSC_BACKFILL_DAYS = 486;
/** The latest days are fetched again: Google completes them 2-3 days late. */
export const GSC_OVERLAP_DAYS = 3;
/** One run fetches at most this many days (the backfill spreads over several nights, gently on the quota). */
export const GSC_MAX_DAYS_PER_RUN = 40;
/** Rows kept per day: the API returns the top rows by clicks, which is what the reports need. */
export const GSC_ROWS_PER_DAY = 5000;

export type GscLocale = 'ro' | 'hu' | 'en';
export type GscDevice = 'desktop' | 'mobile' | 'tablet';

export type GscApiRow = {
  /** In the order of the requested dimensions: page, query, country, device. */
  keys?: unknown;
  clicks?: unknown;
  impressions?: unknown;
  ctr?: unknown;
  position?: unknown;
};

export type SearchRow = {
  page: string;
  query: string;
  country: string;
  device: GscDevice;
  locale: GscLocale;
  clicks: number;
  impressions: number;
  /** Click-through rate × 10000 (so 12.34% is 1234). */
  ctr: number;
  /** Average position × 100. */
  position: number;
};

/** Language of a storefront path: `/hu…` and `/en…` are prefixed, Romanian is the default without prefix. */
export function localeFromPath(path: string): GscLocale {
  const first = path.split('/').filter(Boolean)[0]?.toLowerCase();
  return first === 'hu' || first === 'en' ? first : 'ro';
}

/** The path of a page URL (no host, query or fragment); null when it is not a usable URL. */
export function pathFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const p = decodeURI(u.pathname) || '/';
    return p.length > 300 ? null : p;
  } catch {
    return null;
  }
}

const DEVICES: readonly string[] = ['desktop', 'mobile', 'tablet'];

/** Reads the API rows; rows that do not fit the expected shape are skipped, never guessed. */
export function normalizeRows(raw: readonly GscApiRow[]): SearchRow[] {
  const out: SearchRow[] = [];
  for (const r of raw) {
    if (
      !Array.isArray(r.keys) ||
      r.keys.length !== 4 ||
      !r.keys.every((k) => typeof k === 'string')
    )
      continue;
    const [url, query, country, device] = r.keys as string[];
    const page = pathFromUrl(url!);
    const dev = device!.toLowerCase();
    if (!page || !query || query.length > 250 || !DEVICES.includes(dev)) continue;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
    const clicks = num(r.clicks);
    const impressions = num(r.impressions);
    const ctr = num(r.ctr);
    const position = num(r.position);
    if (clicks === null || impressions === null || ctr === null || position === null) continue;
    out.push({
      page,
      query,
      country: country!.toUpperCase().slice(0, 3),
      device: dev as GscDevice,
      locale: localeFromPath(page),
      clicks: Math.round(clicks),
      impressions: Math.round(impressions),
      ctr: Math.round(ctr * 10000),
      position: Math.round(position * 100),
    });
  }
  return out;
}

export const dayString = (d: Date): string => d.toISOString().slice(0, 10);
const DAY_MS = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number): string =>
  dayString(new Date(dayMs(day) + n * DAY_MS));

/**
 * The days a run fetches, oldest first. Without a cursor: the whole backfill window; with one: the last
 * `overlap` completed days again plus everything newer. The newest day is yesterday. At most `maxDays`.
 */
export function plannedDays(a: {
  now: Date;
  /** The last day that was fetched successfully, or null on the first run. */
  cursor: string | null;
  maxDays?: number;
  backfillDays?: number;
  overlapDays?: number;
}): string[] {
  const end = addDays(dayString(a.now), -1);
  const earliest = addDays(end, -((a.backfillDays ?? GSC_BACKFILL_DAYS) - 1));
  let start = a.cursor ? addDays(a.cursor, -((a.overlapDays ?? GSC_OVERLAP_DAYS) - 1)) : earliest;
  if (start < earliest) start = earliest;
  const days: string[] = [];
  for (
    let d = start;
    d <= end && days.length < (a.maxDays ?? GSC_MAX_DAYS_PER_RUN);
    d = addDays(d, 1)
  )
    days.push(d);
  return days;
}
