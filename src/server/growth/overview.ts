import { Prisma } from '@/generated/prisma/client';
import { NON_SALE_STATUSES } from '@/domain/dashboard';
import {
  buildOverview,
  periods,
  rankTop,
  type LocaleFilter,
  type Overview,
  type OverviewInput,
  type OverviewPeriod,
  type RankedRow,
  type TopRow,
} from '@/domain/growth/overview';
import { prisma } from '@/server/db';
import { getRumSummary } from '@/server/rum';
import { bucharestDay } from './gsc-run';
import { recommendationCounts } from './recommendations';

const num = (v: unknown) => Number(v ?? 0);
const localeSql = (locale: LocaleFilter) =>
  locale === 'all' ? Prisma.empty : Prisma.sql`AND locale::text = ${locale}`;

/** Everything the overview sums, for the period and the one before it (summed per day in SQL). */
export async function loadOverviewInput(
  days: OverviewPeriod,
  locale: LocaleFilter,
  now = new Date(),
): Promise<OverviewInput> {
  const today = bucharestDay(now);
  const { current, previous } = periods(days, today);
  const from = previous.from;
  const to = current.to;

  const search = await prisma.$queryRaw<
    { date: string; locale: string; clicks: number; impressions: number; pos: number }[]
  >`SELECT to_char(date, 'YYYY-MM-DD') AS date, locale,
           SUM(clicks)::float8 AS clicks, SUM(impressions)::float8 AS impressions,
           SUM(position::float8 * impressions)::float8 AS pos
      FROM "SearchQueryDaily"
     WHERE date BETWEEN ${from}::date AND ${to}::date
     GROUP BY 1, 2`;

  const sessions = await prisma.$queryRaw<{ date: string; locale: string | null; value: number }[]>`
    SELECT to_char(date, 'YYYY-MM-DD') AS date, locale, SUM(value)::float8 AS value
      FROM "MetricDaily"
     WHERE source = 'ga4' AND metric = 'sessions' AND date BETWEEN ${from}::date AND ${to}::date
     GROUP BY 1, 2`;

  const nonSale = Prisma.join([...NON_SALE_STATUSES]);
  const orders = await prisma.$queryRaw<
    { date: string; locale: string; channel: string | null; orders: number; revenue: number }[]
  >`SELECT to_char(("createdAt" AT TIME ZONE 'Europe/Bucharest')::date, 'YYYY-MM-DD') AS date,
           locale::text AS locale, channel, COUNT(*)::float8 AS orders,
           SUM(GREATEST(0, "totalBani" - "refundedBani"))::float8 AS revenue
      FROM "Order"
     WHERE status::text NOT IN (${nonSale})
       AND ("createdAt" AT TIME ZONE 'Europe/Bucharest')::date BETWEEN ${from}::date AND ${to}::date
     GROUP BY 1, 2, 3`;

  const rum = await getRumSummary(days, now);
  const mobile = rum.overall.mobile;
  const cwv: OverviewInput['cwv'] = {};
  for (const m of ['LCP', 'INP', 'CLS'] as const)
    if (mobile[m].p75 !== null) cwv[m] = mobile[m].p75;

  return {
    today,
    days,
    locale,
    search: search.map((r) => ({
      date: r.date,
      locale: r.locale,
      clicks: num(r.clicks),
      impressions: num(r.impressions),
      posWeighted: num(r.pos),
    })),
    sessions: sessions.map((r) => ({ date: r.date, locale: r.locale, value: num(r.value) })),
    orders: orders.map((r) => ({
      date: r.date,
      locale: r.locale,
      channel: r.channel,
      orders: num(r.orders),
      revenueBani: num(r.revenue),
    })),
    cwv,
  };
}

export type TopKind = 'query' | 'page';

/** The most clicked queries or pages of the period, with their clicks in the previous one. */
export async function loadTop(
  kind: TopKind,
  days: OverviewPeriod,
  locale: LocaleFilter,
  limit: number,
  now = new Date(),
): Promise<RankedRow[]> {
  const { current, previous } = periods(days, bucharestDay(now));
  const col = Prisma.raw(kind === 'query' ? '"query"' : '"page"');
  const rows = (from: string, to: string, extra: Prisma.Sql, max: number) =>
    prisma.$queryRaw<{ key: string; clicks: number; impressions: number; pos: number }[]>`
      SELECT ${col} AS key, SUM(clicks)::float8 AS clicks, SUM(impressions)::float8 AS impressions,
             SUM(position::float8 * impressions)::float8 AS pos
        FROM "SearchQueryDaily"
       WHERE date BETWEEN ${from}::date AND ${to}::date ${localeSql(locale)} ${extra}
       GROUP BY 1
       ORDER BY clicks DESC, impressions DESC, key ASC
       LIMIT ${max}`;
  const toTop = (r: { key: string; clicks: number; impressions: number; pos: number }): TopRow => ({
    key: r.key,
    clicks: num(r.clicks),
    impressions: num(r.impressions),
    posWeighted: num(r.pos),
  });
  const cur = (await rows(current.from, current.to, Prisma.empty, limit)).map(toTop);
  if (!cur.length) return [];
  const keys = cur.map((r) => r.key);
  const prev = (
    await rows(previous.from, previous.to, Prisma.sql`AND ${col} IN (${Prisma.join(keys)})`, limit)
  ).map(toTop);
  return rankTop(cur, prev, limit);
}

export type Annotation = { date: string; kind: 'promotion' | 'recommendation'; label: string };

/** Things the owner did that may explain a change in the chart: sales starting in the period. */
export async function loadAnnotations(
  range: { from: string; to: string },
  adminLocale: string,
): Promise<Annotation[]> {
  const promos = await prisma.promotion.findMany({
    where: {
      enabled: true,
      startsAt: {
        gte: new Date(`${range.from}T00:00:00Z`),
        lt: new Date(Date.parse(`${range.to}T00:00:00Z`) + 2 * 86_400_000),
      },
    },
    include: { translations: true },
    orderBy: { startsAt: 'asc' },
  });
  const pref = adminLocale === 'en' ? 'en' : 'ro';
  return promos
    .map((p) => ({
      date: bucharestDay(p.startsAt),
      kind: 'promotion' as const,
      label:
        p.translations.find((t) => t.locale === pref)?.name ??
        p.translations.find((t) => t.locale === 'ro')?.name ??
        p.translations[0]?.name ??
        '',
    }))
    .filter((a) => a.date >= range.from && a.date <= range.to);
}

/** Applied recommendations (by a person or the autopilot) are marked in the chart: they may explain a change. */
export async function loadRecommendationAnnotations(range: {
  from: string;
  to: string;
}): Promise<Annotation[]> {
  const rows = await prisma.recommendation.findMany({
    where: {
      status: { in: ['applied', 'measured'] },
      appliedAt: {
        gte: new Date(`${range.from}T00:00:00Z`),
        lt: new Date(Date.parse(`${range.to}T00:00:00Z`) + 2 * 86_400_000),
      },
    },
    orderBy: { appliedAt: 'asc' },
    take: 50,
  });
  return rows
    .map((r) => ({
      date: bucharestDay(r.appliedAt!),
      kind: 'recommendation' as const,
      label: r.title,
    }))
    .filter((a) => a.date >= range.from && a.date <= range.to);
}

export type Todos = { newOrders: number; pendingRecommendations: number; autoApplied: number };

/** "Today's to-do": new orders, recommendations waiting for a decision, and what the autopilot did this week. */
export async function loadTodos(): Promise<Todos> {
  const counts = await recommendationCounts();
  return {
    newOrders: await prisma.order.count({ where: { status: 'NEW' } }),
    pendingRecommendations: counts.pending,
    autoApplied: counts.autoApplied7d,
  };
}

export async function getOverview(
  days: OverviewPeriod,
  locale: LocaleFilter,
  adminLocale: string,
  now = new Date(),
): Promise<{
  overview: Overview;
  queries: RankedRow[];
  pages: RankedRow[];
  annotations: Annotation[];
  todos: Todos;
}> {
  const input = await loadOverviewInput(days, locale, now);
  const overview = buildOverview(input);
  return {
    overview,
    queries: await loadTop('query', days, locale, 10, now),
    pages: await loadTop('page', days, locale, 10, now),
    annotations: [
      ...(await loadAnnotations(overview.range, adminLocale)),
      ...(await loadRecommendationAnnotations(overview.range)),
    ].sort((a, b) => a.date.localeCompare(b.date)),
    todos: await loadTodos(),
  };
}
