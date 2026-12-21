/**
 * The Growth → Overview numbers (SPEC-GROWTH S6.5 / chapter 4): KPI cards with the previous period, the daily
 * series and the top lists, from rows the server has already summed per day. Pure functions: every number on
 * the page is a sum of source rows, which the unit tests check.
 */
import type { RumMetric } from '../rum';
import type { Channel } from './attribution';
import { addDays } from './gsc';

export const OVERVIEW_PERIODS = [7, 28, 90] as const;
export type OverviewPeriod = (typeof OVERVIEW_PERIODS)[number];
export const OVERVIEW_LOCALES = ['all', 'ro', 'hu', 'en'] as const;
export type LocaleFilter = (typeof OVERVIEW_LOCALES)[number];

export type DayRange = { from: string; to: string };

/** Search Console rows summed per day and language. `posWeighted` = Σ(position × 100 × impressions). */
export type SearchAgg = {
  date: string;
  locale: string;
  clicks: number;
  impressions: number;
  posWeighted: number;
};
export type SessionAgg = { date: string; locale: string | null; value: number };
/** Orders that count as sales, per day, language and channel (bani). */
export type OrderAgg = {
  date: string;
  locale: string;
  channel: string | null;
  orders: number;
  revenueBani: number;
};

export type OverviewParams = { days: OverviewPeriod; locale: LocaleFilter };

type Raw = string | string[] | undefined;
const first = (v: Raw) => (Array.isArray(v) ? v[0] : v);

export function parseOverviewParams(q: { days?: Raw; locale?: Raw }): OverviewParams {
  const days = Number(first(q.days));
  const locale = first(q.locale);
  return {
    days: (OVERVIEW_PERIODS as readonly number[]).includes(days) ? (days as OverviewPeriod) : 28,
    locale: (OVERVIEW_LOCALES as readonly string[]).includes(locale ?? '')
      ? (locale as LocaleFilter)
      : 'all',
  };
}

/** The period ends yesterday (today's numbers are incomplete); the previous one is as long and right before. */
export function periods(days: number, today: string): { current: DayRange; previous: DayRange } {
  const to = addDays(today, -1);
  const from = addDays(to, -(days - 1));
  return {
    current: { from, to },
    previous: { from: addDays(from, -days), to: addDays(from, -1) },
  };
}

const inRange = (date: string, r: DayRange) => date >= r.from && date <= r.to;
const matches = (locale: string | null, filter: LocaleFilter) =>
  filter === 'all' || locale === filter;

export type SearchTotals = {
  clicks: number;
  impressions: number;
  /** Basis points: 500 = 5.00 %. */
  ctrBps: number;
  /** Impression-weighted average position × 100; null without impressions. */
  position100: number | null;
};

export function finishSearch(
  clicks: number,
  impressions: number,
  posWeighted: number,
): SearchTotals {
  return {
    clicks,
    impressions,
    ctrBps: impressions > 0 ? Math.round((clicks * 10_000) / impressions) : 0,
    position100: impressions > 0 ? Math.round(posWeighted / impressions) : null,
  };
}

export function sumSearch(rows: SearchAgg[], range: DayRange, locale: LocaleFilter): SearchTotals {
  let clicks = 0;
  let impressions = 0;
  let pos = 0;
  for (const r of rows) {
    if (!inRange(r.date, range) || !matches(r.locale, locale)) continue;
    clicks += r.clicks;
    impressions += r.impressions;
    pos += r.posWeighted;
  }
  return finishSearch(clicks, impressions, pos);
}

export function sumSessions(rows: SessionAgg[], range: DayRange, locale: LocaleFilter): number {
  return rows
    .filter((r) => inRange(r.date, range) && matches(r.locale, locale))
    .reduce((a, r) => a + r.value, 0);
}

export type ChannelKey = Channel | 'unknown';
export type OrderTotals = {
  orders: number;
  revenueBani: number;
  byChannel: Partial<Record<ChannelKey, { orders: number; revenueBani: number }>>;
};

export function sumOrders(rows: OrderAgg[], range: DayRange, locale: LocaleFilter): OrderTotals {
  const out: OrderTotals = { orders: 0, revenueBani: 0, byChannel: {} };
  for (const r of rows) {
    if (!inRange(r.date, range) || !matches(r.locale, locale)) continue;
    out.orders += r.orders;
    out.revenueBani += r.revenueBani;
    const key = (r.channel ?? 'unknown') as ChannelKey;
    const c = (out.byChannel[key] ??= { orders: 0, revenueBani: 0 });
    c.orders += r.orders;
    c.revenueBani += r.revenueBani;
  }
  return out;
}

/** Orders per 100 sessions in basis points; null when there were no sessions to divide by. */
export const conversionBps = (orders: number, sessions: number): number | null =>
  sessions > 0 ? Math.round((orders * 10_000) / sessions) : null;

/** The change in whole percent; null when there is nothing to compare with. */
export const deltaPercent = (current: number, previous: number): number | null =>
  previous > 0 ? Math.round(((current - previous) / previous) * 100) : null;

export type TopRow = {
  key: string;
  clicks: number;
  impressions: number;
  posWeighted: number;
};
export type RankedRow = SearchTotals & {
  key: string;
  previousClicks: number | null;
  deltaPercent: number | null;
};

/** Top rows by clicks (more impressions first on a tie), each with its clicks in the previous period. */
export function rankTop(current: TopRow[], previous: TopRow[], limit: number): RankedRow[] {
  const prev = new Map(previous.map((p) => [p.key, p.clicks]));
  return [...current]
    .sort(
      (a, b) => b.clicks - a.clicks || b.impressions - a.impressions || a.key.localeCompare(b.key),
    )
    .slice(0, limit)
    .map((r) => {
      const before = prev.get(r.key) ?? null;
      return {
        key: r.key,
        ...finishSearch(r.clicks, r.impressions, r.posWeighted),
        previousClicks: before,
        deltaPercent: before === null ? null : deltaPercent(r.clicks, before),
      };
    });
}

export type OverviewInput = {
  today: string;
  days: OverviewPeriod;
  locale: LocaleFilter;
  search: SearchAgg[];
  sessions: SessionAgg[];
  orders: OrderAgg[];
  /** The own-RUM p75 values (natural units: ms; CLS as a number), when there are any. */
  cwv: Partial<Record<RumMetric, number>>;
};

export type KpiKey =
  'clicks' | 'impressions' | 'ctr' | 'position' | 'sessions' | 'conversion' | 'revenue';
export type Kpi = {
  key: KpiKey;
  /** Count, basis points (ctr, conversion), position × 100 or bani, by key; null when it cannot be known. */
  value: number | null;
  previous: number | null;
  deltaPercent: number | null;
  /** Whether a rise is good: a lower average position is better. */
  betterWhen: 'up' | 'down';
};

export type DayPoint = {
  date: string;
  clicks: number;
  impressions: number;
  position100: number | null;
  sessions: number;
  orders: number;
  revenueBani: number;
};

export type Overview = {
  range: DayRange;
  previousRange: DayRange;
  kpis: Kpi[];
  channels: OrderTotals['byChannel'];
  daily: DayPoint[];
  cwv: OverviewInput['cwv'];
};

function kpi(
  key: KpiKey,
  value: number | null,
  previous: number | null,
  betterWhen: 'up' | 'down' = 'up',
): Kpi {
  return {
    key,
    value,
    previous,
    deltaPercent: value !== null && previous !== null ? deltaPercent(value, previous) : null,
    betterWhen,
  };
}

export function dailyPoints(input: OverviewInput, range: DayRange): DayPoint[] {
  const points: DayPoint[] = [];
  for (let d = range.from; d <= range.to; d = addDays(d, 1)) {
    const day = { from: d, to: d };
    const s = sumSearch(input.search, day, input.locale);
    const o = sumOrders(input.orders, day, input.locale);
    points.push({
      date: d,
      clicks: s.clicks,
      impressions: s.impressions,
      position100: s.position100,
      sessions: sumSessions(input.sessions, day, input.locale),
      orders: o.orders,
      revenueBani: o.revenueBani,
    });
  }
  return points;
}

export function buildOverview(input: OverviewInput): Overview {
  const { current, previous } = periods(input.days, input.today);
  const s = sumSearch(input.search, current, input.locale);
  const sp = sumSearch(input.search, previous, input.locale);
  const sess = sumSessions(input.sessions, current, input.locale);
  const sessPrev = sumSessions(input.sessions, previous, input.locale);
  const o = sumOrders(input.orders, current, input.locale);
  const op = sumOrders(input.orders, previous, input.locale);
  return {
    range: current,
    previousRange: previous,
    kpis: [
      kpi('clicks', s.clicks, sp.clicks),
      kpi('impressions', s.impressions, sp.impressions),
      kpi('ctr', s.ctrBps, sp.ctrBps),
      kpi('position', s.position100, sp.position100, 'down'),
      kpi('sessions', sess, sessPrev),
      kpi('conversion', conversionBps(o.orders, sess), conversionBps(op.orders, sessPrev)),
      kpi('revenue', o.revenueBani, op.revenueBani),
    ],
    channels: o.byChannel,
    daily: dailyPoints(input, current),
    cwv: input.cwv,
  };
}

/** 12345 bani → "123.45" without floating point. */
export function baniToDecimal(bani: number): string {
  const sign = bani < 0 ? '-' : '';
  const abs = Math.abs(bani);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

const hundredths = (n: number | null) => (n === null ? '' : baniToDecimal(n));

/** The daily table of the period for the CSV export: ctr as a percent, position and revenue as decimals. */
export function dailyCsvRows(input: OverviewInput): string[][] {
  const { current } = periods(input.days, input.today);
  const header = [
    'date',
    'clicks',
    'impressions',
    'ctr_percent',
    'position',
    'sessions',
    'orders',
    'revenue',
  ];
  const body = dailyPoints(input, current).map((p) => [
    p.date,
    String(p.clicks),
    String(p.impressions),
    baniToDecimal(p.impressions > 0 ? Math.round((p.clicks * 10_000) / p.impressions) : 0),
    hundredths(p.position100),
    String(p.sessions),
    String(p.orders),
    baniToDecimal(p.revenueBani),
  ]);
  return [header, ...body];
}

/** The top queries or pages for the CSV export. */
export function topCsvRows(kind: 'query' | 'page', rows: RankedRow[]): string[][] {
  return [
    [kind, 'clicks', 'impressions', 'ctr_percent', 'position', 'previous_clicks'],
    ...rows.map((r) => [
      r.key,
      String(r.clicks),
      String(r.impressions),
      baniToDecimal(r.ctrBps),
      hundredths(r.position100),
      r.previousClicks === null ? '' : String(r.previousClicks),
    ]),
  ];
}
