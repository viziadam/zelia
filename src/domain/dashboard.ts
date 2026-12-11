// Dashboard rules (SPEC 5.1): revenue figures, the daily chart series and the tax-threshold monitor.
// Pure and framework-free; money is integer (bani, EUR cents, HUF forint), never float.
import { localParts } from './delivery';
import type { OrderStatus } from './order-state';
import { localInputToUtc } from './promotion-form';

export type SaleOrder = {
  createdAt: Date;
  status: string;
  totalBani: number;
  refundedBani: number;
  vatIncludedBani: number;
};

/** Orders that are not (yet / any more) sales: unpaid, cancelled or fully refunded. */
export const NON_SALE_STATUSES: readonly OrderStatus[] = [
  'NEW',
  'AWAITING_PAYMENT',
  'CANCELLED',
  'REFUNDED',
];
export const countsAsSale = (o: Pick<SaleOrder, 'status'>): boolean =>
  !(NON_SALE_STATUSES as readonly string[]).includes(o.status);

/** What the customer finally paid: the total minus what was refunded. */
export const revenueBani = (o: SaleOrder): number => Math.max(0, o.totalBani - o.refundedBani);

/** The turnover that counts for tax limits: revenue without the VAT in it. */
export const turnoverBani = (o: SaleOrder): number =>
  Math.max(0, o.totalBani - o.refundedBani - o.vatIncludedBani);

// ───────────── Periods ─────────────

export const PERIOD_KEYS = ['today', 'week', 'month', 'year'] as const;
export type PeriodKey = (typeof PERIOD_KEYS)[number];

export const addDaysIso = (iso: string, days: number): string => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Local midnight of a calendar date in `timeZone`, as a UTC instant. */
export const localMidnight = (iso: string, timeZone: string): Date =>
  localInputToUtc(`${iso}T00:00`, timeZone) ?? new Date(`${iso}T00:00:00Z`);

/**
 * Today, the last 7 days, the last 30 days (both including today) and this calendar year, from the
 * shop's local midnight until `now`.
 */
export function dashboardPeriods(
  now: Date,
  timeZone: string,
): Record<PeriodKey, { from: Date; to: Date }> {
  const today = localParts(now, timeZone).date;
  const at = (iso: string) => ({ from: localMidnight(iso, timeZone), to: now });
  return {
    today: at(today),
    week: at(addDaysIso(today, -6)),
    month: at(addDaysIso(today, -29)),
    year: at(`${today.slice(0, 4)}-01-01`),
  };
}

// ───────────── KPIs and chart ─────────────

export type Kpi = { revenueBani: number; orders: number; averageBani: number };

export function kpis(orders: readonly SaleOrder[], range: { from: Date; to: Date }): Kpi {
  let revenue = 0;
  let count = 0;
  for (const o of orders) {
    if (!countsAsSale(o) || o.createdAt < range.from || o.createdAt > range.to) continue;
    revenue += revenueBani(o);
    count++;
  }
  return {
    revenueBani: revenue,
    orders: count,
    averageBani: count === 0 ? 0 : Math.round(revenue / count),
  };
}

export type DayPoint = { day: string; revenueBani: number; orders: number };

/** One point per local day for the last `days` days (today last); days without sales are zero. */
export function dailySeries(
  orders: readonly SaleOrder[],
  now: Date,
  timeZone: string,
  days = 30,
): DayPoint[] {
  const today = localParts(now, timeZone).date;
  const points = new Map<string, DayPoint>();
  for (let i = days - 1; i >= 0; i--) {
    const day = addDaysIso(today, -i);
    points.set(day, { day, revenueBani: 0, orders: 0 });
  }
  for (const o of orders) {
    if (!countsAsSale(o)) continue;
    const p = points.get(localParts(o.createdAt, timeZone).date);
    if (!p) continue;
    p.revenueBani += revenueBani(o);
    p.orders++;
  }
  return [...points.values()];
}

// ───────────── Tax-threshold monitor ─────────────

/** The limits in whole currency units; they are settings, the defaults are the 2026 values. */
export type TaxLimits = {
  /** EU distance-sales limit, EUR. */
  euDistanceEur: number;
  /** Romanian SME turnover limit, RON. */
  roSmeRon: number;
  /** EU-wide SME turnover limit, EUR. */
  euSmeEur: number;
  /** Hungarian flat-rate tax limit, HUF. */
  hufFlat: number;
};
export const TAX_LIMIT_DEFAULTS: TaxLimits = {
  euDistanceEur: 10_000,
  roSmeRon: 395_000,
  euSmeEur: 100_000,
  hufFlat: 19_368_000,
};
export const TAX_LIMIT_KEYS = ['euDistanceEur', 'roSmeRon', 'euSmeEur', 'hufFlat'] as const;

export type TaxLevel = 'ok' | 'warn' | 'danger' | 'unknown';
export const WARN_TENTHS = 800;
export const DANGER_TENTHS = 950;

export type TaxMonitorKey = 'euDistance' | 'roSme' | 'euSme' | 'hufFlat';
export type TaxMonitorItem = {
  key: TaxMonitorKey;
  currency: 'EUR' | 'RON' | 'HUF';
  /** Minor units: EUR cents, bani, HUF forint; null when the exchange rate is missing. */
  amount: number | null;
  limit: number;
  /** Percent of the limit in tenths (873 = 87.3 %), rounded down; null with no amount. */
  percentTenths: number | null;
  level: TaxLevel;
};

export const levelOf = (percentTenths: number | null): TaxLevel =>
  percentTenths === null
    ? 'unknown'
    : percentTenths >= DANGER_TENTHS
      ? 'danger'
      : percentTenths >= WARN_TENTHS
        ? 'warn'
        : 'ok';

/**
 * This year's turnover against the four limits. `turnoverBani` is the shop's whole year in bani;
 * `eurRon` is RON per EUR and `hufRon` RON per HUF (the daily rate of the chosen source).
 * TODO(owner-decision): one rate for the whole year; the monitor only sees this shop's sales.
 */
export function taxMonitor(a: {
  turnoverBani: number;
  limits: TaxLimits;
  eurRon: number | null;
  hufRon: number | null;
}): TaxMonitorItem[] {
  const eurCents = a.eurRon && a.eurRon > 0 ? Math.round(a.turnoverBani / a.eurRon) : null;
  const forint = a.hufRon && a.hufRon > 0 ? Math.round(a.turnoverBani / 100 / a.hufRon) : null;
  const item = (
    key: TaxMonitorKey,
    currency: TaxMonitorItem['currency'],
    amount: number | null,
    limitUnits: number,
  ): TaxMonitorItem => {
    const limit = currency === 'HUF' ? limitUnits : limitUnits * 100;
    const percentTenths = amount === null ? null : Math.floor((amount * 1000) / limit);
    return { key, currency, amount, limit, percentTenths, level: levelOf(percentTenths) };
  };
  return [
    item('euDistance', 'EUR', eurCents, a.limits.euDistanceEur),
    item('roSme', 'RON', a.turnoverBani, a.limits.roSmeRon),
    item('euSme', 'EUR', eurCents, a.limits.euSmeEur),
    item('hufFlat', 'HUF', forint, a.limits.hufFlat),
  ];
}

// ───────────── The limits form ─────────────

export type TaxLimitsInput = Record<(typeof TAX_LIMIT_KEYS)[number], string>;
export type TaxLimitsErrors = Partial<
  Record<(typeof TAX_LIMIT_KEYS)[number], 'required' | 'invalid'>
>;

/** Whole units; spaces and non-breaking spaces as thousands separators are fine. */
export function validateTaxLimits(
  input: TaxLimitsInput,
): { ok: true; data: TaxLimits } | { ok: false; errors: TaxLimitsErrors } {
  const errors: TaxLimitsErrors = {};
  const data = { ...TAX_LIMIT_DEFAULTS };
  for (const k of TAX_LIMIT_KEYS) {
    const raw = input[k].replace(/[\s  ]/g, '');
    if (!raw) errors[k] = 'required';
    else if (!/^\d{1,12}$/.test(raw) || Number(raw) <= 0) errors[k] = 'invalid';
    else data[k] = Number(raw);
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, data };
}
