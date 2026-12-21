import { describe, expect, it } from 'vitest';
import {
  buildOverview,
  conversionBps,
  dailyCsvRows,
  deltaPercent,
  parseOverviewParams,
  periods,
  rankTop,
  sumOrders,
  sumSearch,
  sumSessions,
  type OrderAgg,
  type SearchAgg,
  type SessionAgg,
} from './overview';

const search: SearchAgg[] = [
  { date: '2026-12-10', locale: 'ro', clicks: 10, impressions: 200, posWeighted: 200 * 500 },
  { date: '2026-12-10', locale: 'hu', clicks: 4, impressions: 100, posWeighted: 100 * 1000 },
  { date: '2026-12-15', locale: 'ro', clicks: 6, impressions: 100, posWeighted: 100 * 300 },
  // Outside of a 7-day window ending 2026-12-19.
  { date: '2026-12-01', locale: 'ro', clicks: 99, impressions: 999, posWeighted: 999 * 100 },
];
const sessions: SessionAgg[] = [
  { date: '2026-12-10', locale: 'ro', value: 80 },
  { date: '2026-12-15', locale: 'hu', value: 20 },
];
const orders: OrderAgg[] = [
  { date: '2026-12-10', locale: 'ro', channel: 'organic', orders: 2, revenueBani: 30000 },
  { date: '2026-12-15', locale: 'hu', channel: null, orders: 1, revenueBani: 9999 },
  { date: '2026-12-16', locale: 'ro', channel: 'paid', orders: 1, revenueBani: 5000 },
];

describe('periods', () => {
  it('ends yesterday and compares with the same number of days before', () => {
    expect(periods(7, '2026-12-20')).toEqual({
      current: { from: '2026-12-13', to: '2026-12-19' },
      previous: { from: '2026-12-06', to: '2026-12-12' },
    });
  });
});

describe('parseOverviewParams', () => {
  it('falls back to 28 days and all languages for anything unknown', () => {
    expect(parseOverviewParams({})).toEqual({ days: 28, locale: 'all' });
    expect(parseOverviewParams({ days: '90', locale: 'hu' })).toEqual({ days: 90, locale: 'hu' });
    expect(parseOverviewParams({ days: '5', locale: 'xx' })).toEqual({ days: 28, locale: 'all' });
    expect(parseOverviewParams({ days: ['7'], locale: ['en'] })).toEqual({ days: 7, locale: 'en' });
  });
});

describe('search totals', () => {
  const range = { from: '2026-12-06', to: '2026-12-19' };
  it('equal the sums of the source rows in the range', () => {
    const t = sumSearch(search, range, 'all');
    expect(t.clicks).toBe(20);
    expect(t.impressions).toBe(400);
    expect(t.ctrBps).toBe(500); // 20 / 400 = 5.00 %
    // Impression-weighted: (200*500 + 100*1000 + 100*300) / 400 = 575 -> stored x100
    expect(t.position100).toBe(575);
  });
  it('filters by language', () => {
    const hu = sumSearch(search, range, 'hu');
    expect(hu).toEqual({ clicks: 4, impressions: 100, ctrBps: 400, position100: 1000 });
  });
  it('has no position and no CTR without impressions', () => {
    expect(sumSearch([], range, 'all')).toEqual({
      clicks: 0,
      impressions: 0,
      ctrBps: 0,
      position100: null,
    });
  });
});

describe('sessions, orders and conversion', () => {
  const range = { from: '2026-12-06', to: '2026-12-19' };
  it('sums sessions and orders, with revenue per channel', () => {
    expect(sumSessions(sessions, range, 'all')).toBe(100);
    expect(sumSessions(sessions, range, 'hu')).toBe(20);
    const o = sumOrders(orders, range, 'all');
    expect(o.orders).toBe(4);
    expect(o.revenueBani).toBe(44999);
    expect(o.byChannel.organic).toEqual({ orders: 2, revenueBani: 30000 });
    expect(o.byChannel.paid).toEqual({ orders: 1, revenueBani: 5000 });
    // An untagged order is counted as unknown, not lost.
    expect(o.byChannel.unknown).toEqual({ orders: 1, revenueBani: 9999 });
    const channelSum = Object.values(o.byChannel).reduce((a, c) => a + c.revenueBani, 0);
    expect(channelSum).toBe(o.revenueBani);
  });
  it('computes the conversion rate in basis points, null without sessions', () => {
    expect(conversionBps(4, 100)).toBe(400);
    expect(conversionBps(1, 3)).toBe(3333);
    expect(conversionBps(5, 0)).toBeNull();
  });
});

describe('deltaPercent', () => {
  it('is a rounded percentage, null when the previous value is zero', () => {
    expect(deltaPercent(150, 100)).toBe(50);
    expect(deltaPercent(70, 100)).toBe(-30);
    expect(deltaPercent(5, 0)).toBeNull();
    expect(deltaPercent(0, 0)).toBeNull();
  });
});

describe('rankTop', () => {
  it('ranks by clicks and carries the change against the previous period', () => {
    const cur = [
      { key: 'a', clicks: 5, impressions: 100, posWeighted: 100 * 400 },
      { key: 'b', clicks: 9, impressions: 50, posWeighted: 50 * 200 },
      { key: 'c', clicks: 5, impressions: 300, posWeighted: 300 * 900 },
    ];
    const prev = [{ key: 'b', clicks: 6, impressions: 40, posWeighted: 40 * 250 }];
    const top = rankTop(cur, prev, 2);
    expect(top.map((r) => r.key)).toEqual(['b', 'c']); // ties on clicks: more impressions first
    expect(top[0]).toMatchObject({
      clicks: 9,
      ctrBps: 1800,
      position100: 200,
      previousClicks: 6,
      deltaPercent: 50,
    });
    expect(top[1]!.previousClicks).toBeNull();
  });
});

describe('buildOverview', () => {
  const o = buildOverview({
    today: '2026-12-20',
    days: 7,
    locale: 'all',
    search,
    sessions,
    orders,
    cwv: { LCP: 2300, INP: 180, CLS: 80 },
  });
  it('lists the KPI cards with the previous period', () => {
    const clicks = o.kpis.find((k) => k.key === 'clicks')!;
    expect(clicks.value).toBe(6); // 2026-12-13..19: only the 12-15 row
    expect(clicks.previous).toBe(14); // 2026-12-06..12
    expect(clicks.deltaPercent).toBe(-57);
    expect(o.kpis.map((k) => k.key)).toEqual([
      'clicks',
      'impressions',
      'ctr',
      'position',
      'sessions',
      'conversion',
      'revenue',
    ]);
    expect(o.kpis.find((k) => k.key === 'position')!.betterWhen).toBe('down');
  });
  it('has one point per day of the period, zeros included', () => {
    expect(o.daily).toHaveLength(7);
    expect(o.daily[0]!.date).toBe('2026-12-13');
    expect(o.daily.find((d) => d.date === '2026-12-15')!.clicks).toBe(6);
    expect(o.daily.reduce((a, d) => a + d.clicks, 0)).toBe(o.kpis[0]!.value);
  });
  it('carries the CWV values', () => {
    expect(o.cwv).toEqual({ LCP: 2300, INP: 180, CLS: 80 });
  });
});

describe('dailyCsvRows', () => {
  it('writes a header and one row per day with money as a decimal string', () => {
    const rows = dailyCsvRows({
      today: '2026-12-20',
      days: 7,
      locale: 'all',
      search,
      sessions,
      orders,
      cwv: {},
    });
    expect(rows[0]).toEqual([
      'date',
      'clicks',
      'impressions',
      'ctr_percent',
      'position',
      'sessions',
      'orders',
      'revenue',
    ]);
    expect(rows).toHaveLength(8);
    const d15 = rows.find((r) => r[0] === '2026-12-15')!;
    expect(d15).toEqual(['2026-12-15', '6', '100', '6.00', '3.00', '20', '1', '99.99']);
  });
});
