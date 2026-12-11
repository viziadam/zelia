import { describe, expect, it } from 'vitest';
import {
  TAX_LIMIT_DEFAULTS,
  addDaysIso,
  countsAsSale,
  dailySeries,
  dashboardPeriods,
  kpis,
  levelOf,
  taxMonitor,
  turnoverBani,
  validateTaxLimits,
  type SaleOrder,
} from './dashboard';

const TZ = 'Europe/Bucharest';
const order = (over: Partial<SaleOrder> & { at: string }): SaleOrder => ({
  createdAt: new Date(over.at),
  status: 'CONFIRMED',
  totalBani: 10_000,
  refundedBani: 0,
  vatIncludedBani: 0,
  ...over,
});

describe('sales', () => {
  it('unpaid, cancelled and fully refunded orders are not sales', () => {
    for (const s of ['NEW', 'AWAITING_PAYMENT', 'CANCELLED', 'REFUNDED'])
      expect(countsAsSale({ status: s })).toBe(false);
    for (const s of [
      'CONFIRMED',
      'FORWARDED',
      'SHIPPED',
      'DELIVERED',
      'CLOSED',
      'RETURN_IN_PROGRESS',
    ])
      expect(countsAsSale({ status: s })).toBe(true);
  });
  it('turnover is the total without refunds and without the VAT in it, never negative', () => {
    const o = order({
      at: '2026-06-01T10:00:00Z',
      totalBani: 12_100,
      refundedBani: 2_100,
      vatIncludedBani: 1_000,
    });
    expect(turnoverBani(o)).toBe(9_000);
    expect(turnoverBani({ ...o, refundedBani: 12_100 })).toBe(0);
  });
});

describe('periods', () => {
  it('start at the shop-local midnight (EET and EEST)', () => {
    const p = dashboardPeriods(new Date('2026-12-11T10:00:00Z'), TZ);
    expect(p.today.from.toISOString()).toBe('2026-12-10T22:00:00.000Z');
    expect(p.week.from.toISOString()).toBe('2026-12-04T22:00:00.000Z');
    expect(p.month.from.toISOString()).toBe('2026-11-11T22:00:00.000Z');
    expect(p.year.from.toISOString()).toBe('2025-12-31T22:00:00.000Z');
    const summer = dashboardPeriods(new Date('2026-07-15T10:00:00Z'), TZ);
    expect(summer.today.from.toISOString()).toBe('2026-07-14T21:00:00.000Z');
  });
  it('a period over the autumn clock change still starts at local midnight', () => {
    const p = dashboardPeriods(new Date('2026-10-27T10:00:00Z'), TZ);
    expect(p.week.from.toISOString()).toBe('2026-10-20T21:00:00.000Z');
    expect(p.today.from.toISOString()).toBe('2026-10-26T22:00:00.000Z');
  });
  it('just after local midnight is already the next day', () => {
    const p = dashboardPeriods(new Date('2026-12-11T22:30:00Z'), TZ);
    expect(p.today.from.toISOString()).toBe('2026-12-11T22:00:00.000Z');
  });
  it('adds days to a calendar date', () => {
    expect(addDaysIso('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysIso('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('kpis', () => {
  const now = new Date('2026-12-11T10:00:00Z');
  const orders = [
    order({ at: '2026-12-11T08:00:00Z', totalBani: 10_000 }),
    order({ at: '2026-12-11T09:00:00Z', totalBani: 5_001, refundedBani: 1 }),
    order({ at: '2026-12-11T09:30:00Z', totalBani: 99_999, status: 'CANCELLED' }),
    order({ at: '2026-12-08T09:00:00Z', totalBani: 20_000 }),
    order({ at: '2026-10-01T09:00:00Z', totalBani: 30_000 }),
  ];
  it('adds revenue and orders of the range; the average is rounded', () => {
    const p = dashboardPeriods(now, TZ);
    expect(kpis(orders, p.today)).toEqual({ revenueBani: 15_000, orders: 2, averageBani: 7_500 });
    expect(kpis(orders, p.week)).toEqual({ revenueBani: 35_000, orders: 3, averageBani: 11_667 });
    expect(kpis(orders, p.year).orders).toBe(4);
  });
  it('an empty range is all zero', () => {
    expect(kpis([], dashboardPeriods(now, TZ).today)).toEqual({
      revenueBani: 0,
      orders: 0,
      averageBani: 0,
    });
  });
});

describe('dailySeries', () => {
  it('has one point per local day, today last, with zero days filled in', () => {
    const now = new Date('2026-12-11T22:30:00Z'); // already 12 Dec locally
    const s = dailySeries(
      [
        order({ at: '2026-12-11T21:30:00Z', totalBani: 700 }), // 11 Dec 23:30 local
        order({ at: '2026-12-11T22:10:00Z', totalBani: 300 }), // 12 Dec 00:10 local
        order({ at: '2026-12-12T00:00:00Z', totalBani: 100 }),
      ],
      now,
      TZ,
      3,
    );
    expect(s).toEqual([
      { day: '2026-12-10', revenueBani: 0, orders: 0 },
      { day: '2026-12-11', revenueBani: 700, orders: 1 },
      { day: '2026-12-12', revenueBani: 400, orders: 2 },
    ]);
    expect(dailySeries([], now, TZ)).toHaveLength(30);
  });
});

describe('taxMonitor', () => {
  const limits = TAX_LIMIT_DEFAULTS;
  it('defaults are the 2026 limits', () => {
    expect(limits).toEqual({
      euDistanceEur: 10_000,
      roSmeRon: 395_000,
      euSmeEur: 100_000,
      hufFlat: 19_368_000,
    });
  });
  it('converts the turnover and gives the percent of each limit (rounded down to a tenth)', () => {
    // 200 000 RON at 5 RON/EUR and 0.0125 RON/HUF (80 HUF/RON)
    const items = taxMonitor({ turnoverBani: 20_000_000, limits, eurRon: 5, hufRon: 0.0125 });
    const by = Object.fromEntries(items.map((i) => [i.key, i]));
    expect(by.euDistance).toMatchObject({ currency: 'EUR', amount: 4_000_000, limit: 1_000_000 });
    expect(by.euDistance!.percentTenths).toBe(4000); // 400 % of 10 000 EUR
    expect(by.roSme).toMatchObject({ amount: 20_000_000, limit: 39_500_000, percentTenths: 506 });
    expect(by.euSme).toMatchObject({ amount: 4_000_000, limit: 10_000_000, percentTenths: 400 });
    expect(by.hufFlat).toMatchObject({ currency: 'HUF', amount: 16_000_000, limit: 19_368_000 });
    expect(by.hufFlat!.percentTenths).toBe(826);
    expect(by.roSme!.level).toBe('ok');
    expect(by.hufFlat!.level).toBe('warn');
    expect(by.euDistance!.level).toBe('danger');
  });
  it('levels switch at exactly 80 % and 95 %', () => {
    expect(levelOf(799)).toBe('ok');
    expect(levelOf(800)).toBe('warn');
    expect(levelOf(949)).toBe('warn');
    expect(levelOf(950)).toBe('danger');
    expect(levelOf(1200)).toBe('danger');
    expect(levelOf(null)).toBe('unknown');
    // 79 999 of 100 000 EUR is not yet yellow, 80 000 is
    const at = (eur: number) =>
      taxMonitor({ turnoverBani: eur * 100 * 5, limits, eurRon: 5, hufRon: 0.0125 }).find(
        (i) => i.key === 'euSme',
      )!;
    expect(at(79_999).level).toBe('ok');
    expect(at(80_000).level).toBe('warn');
    expect(at(95_000).level).toBe('danger');
  });
  it('without an exchange rate the converted figures are unknown, the RON one still works', () => {
    const items = taxMonitor({ turnoverBani: 1_000_000, limits, eurRon: null, hufRon: null });
    expect(items.map((i) => i.level)).toEqual(['unknown', 'ok', 'unknown', 'unknown']);
    expect(items[1]!.amount).toBe(1_000_000);
  });
  it('a custom HUF limit is used', () => {
    const items = taxMonitor({
      turnoverBani: 100_000,
      limits: { ...limits, hufFlat: 20_000 },
      eurRon: 5,
      hufRon: 0.0125,
    });
    expect(items[3]!.percentTenths).toBe(4000);
  });
});

describe('validateTaxLimits', () => {
  const ok = {
    euDistanceEur: '10 000',
    roSmeRon: '395000',
    euSmeEur: '100 000',
    hufFlat: '19 368 000',
  };
  it('accepts whole numbers with separators', () => {
    expect(validateTaxLimits(ok)).toEqual({ ok: true, data: TAX_LIMIT_DEFAULTS });
  });
  it('rejects empty, zero, negative and decimal values per field', () => {
    expect(
      validateTaxLimits({
        ...ok,
        euDistanceEur: '',
        roSmeRon: '0',
        euSmeEur: '-5',
        hufFlat: '1.5',
      }),
    ).toEqual({
      ok: false,
      errors: {
        euDistanceEur: 'required',
        roSmeRon: 'invalid',
        euSmeEur: 'invalid',
        hufFlat: 'invalid',
      },
    });
  });
});
