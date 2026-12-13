import { describe, expect, it } from 'vitest';
import {
  couponUsage,
  currentMonth,
  dateRange,
  eprReport,
  formatKg,
  lineNetBani,
  loyaltyLiability,
  marginReport,
  monthRange,
  monthlyTurnover,
  salesByCategory,
  salesByProduct,
  type SaleLine,
} from './reports';

const TZ = 'Europe/Bucharest';

describe('periods', () => {
  it('a month is the local calendar month, half-open (EET and EEST)', () => {
    expect(monthRange('2026-11', TZ)).toEqual({
      from: new Date('2026-10-31T22:00:00Z'),
      to: new Date('2026-11-30T22:00:00Z'),
    });
    // October 2026 has the clock change: 31 days of 24 h plus one hour
    const oct = monthRange('2026-10', TZ)!;
    expect(oct.from.toISOString()).toBe('2026-09-30T21:00:00.000Z');
    expect(oct.to.toISOString()).toBe('2026-10-31T22:00:00.000Z');
    expect(monthRange('2026-12', TZ)!.to.toISOString()).toBe('2026-12-31T22:00:00.000Z');
  });
  it('refuses malformed months', () => {
    for (const bad of ['2026-13', '2026-00', '26-01', '2026-1', '', 'x'])
      expect(monthRange(bad, TZ)).toBeNull();
  });
  it('the current month is the local one', () => {
    expect(currentMonth(new Date('2026-11-30T22:30:00Z'), TZ)).toBe('2026-12');
  });
  it('a date range includes the last day', () => {
    expect(dateRange('2026-12-01', '2026-12-02', TZ)).toEqual({
      from: new Date('2026-11-30T22:00:00Z'),
      to: new Date('2026-12-02T22:00:00Z'),
    });
    expect(dateRange('2026-12-02', '2026-12-01', TZ)).toBeNull();
    expect(dateRange('x', '2026-12-01', TZ)).toBeNull();
  });
});

describe('eprReport', () => {
  const items = [
    {
      sku: 'A',
      name: 'Troler',
      quantity: 2,
      packaging: [
        { material: 'Carton', grams: 300 },
        { material: 'plastic', grams: 20 },
      ],
    },
    {
      sku: 'B',
      name: 'Rucsac',
      quantity: 3,
      packaging: [
        { material: ' carton ', grams: 150 },
        { material: 'Plastic', grams: 5 },
      ],
    },
    {
      sku: 'A',
      name: 'Troler',
      quantity: 1,
      packaging: [
        { material: 'Carton', grams: 300 },
        { material: 'plastic', grams: 20 },
      ],
    },
    { sku: 'C', name: 'Fără date', quantity: 4, packaging: [] },
  ];
  it('multiplies the unit weight by the shipped quantity and sums per material (exact grams)', () => {
    const r = eprReport(items);
    expect(r.byMaterial).toEqual([
      { material: 'Carton', grams: 600 + 450 + 300 },
      { material: 'plastic', grams: 40 + 15 + 20 },
    ]);
    expect(r.totalGrams).toBe(1350 + 75);
    expect(r.units).toBe(10);
    expect(r.unitsWithoutData).toBe(4);
  });
  it('groups the detail per product and material', () => {
    const r = eprReport(items);
    expect(r.detail).toEqual([
      { sku: 'A', name: 'Troler', material: 'Carton', units: 3, grams: 900 },
      { sku: 'A', name: 'Troler', material: 'plastic', units: 3, grams: 60 },
      { sku: 'B', name: 'Rucsac', material: 'carton', units: 3, grams: 450 },
      { sku: 'B', name: 'Rucsac', material: 'Plastic', units: 3, grams: 15 },
    ]);
    // the material totals are the sum of the detail rows
    expect(r.detail.reduce((s, d) => s + d.grams, 0)).toBe(r.totalGrams);
  });
  it('ignores empty materials and zero weights; an empty month is all zero', () => {
    const r = eprReport([
      {
        sku: 'X',
        name: 'x',
        quantity: 2,
        packaging: [
          { material: ' ', grams: 10 },
          { material: 'paper', grams: 0 },
        ],
      },
    ]);
    expect(r.byMaterial).toEqual([]);
    expect(r.unitsWithoutData).toBe(2);
    expect(eprReport([])).toMatchObject({ totalGrams: 0, units: 0, byMaterial: [], detail: [] });
  });
  it('formats kilograms exactly', () => {
    expect(formatKg(1350)).toBe('1.350');
    expect(formatKg(75)).toBe('0.075');
    expect(formatKg(0)).toBe('0.000');
    expect(formatKg(1_234_567)).toBe('1234.567');
  });
});

const line = (over: Partial<SaleLine> = {}): SaleLine => ({
  orderId: 'o1',
  productId: 'p1',
  sku: 'A',
  name: 'Troler',
  categories: ['Trolere'],
  quantity: 1,
  lineTotalBani: 10_000,
  vatMode: 'HU_SUBJECT_EXEMPT',
  vatRateBps: 0,
  supplierPriceHuf: null,
  ...over,
});

describe('sales', () => {
  it('the net line drops the VAT only in the OSS mode', () => {
    expect(
      lineNetBani(line({ lineTotalBani: 12_100, vatMode: 'OSS_RO_21', vatRateBps: 2100 })),
    ).toBe(10_000);
    expect(lineNetBani(line({ lineTotalBani: 12_100 }))).toBe(12_100);
  });
  it('groups by product with units, distinct orders and net revenue, biggest first', () => {
    const rows = salesByProduct([
      line({ orderId: 'o1', quantity: 2, lineTotalBani: 20_000 }),
      line({ orderId: 'o1', quantity: 1, lineTotalBani: 10_000 }),
      line({ orderId: 'o2', quantity: 1, lineTotalBani: 10_000 }),
      line({ productId: 'p2', sku: 'B', name: 'Rucsac', orderId: 'o2', lineTotalBani: 5_000 }),
    ]);
    expect(rows).toEqual([
      { key: 'p1', label: 'Troler', sku: 'A', units: 4, orders: 2, netBani: 40_000 },
      { key: 'p2', label: 'Rucsac', sku: 'B', units: 1, orders: 1, netBani: 5_000 },
    ]);
  });
  it('a product in two categories counts in both; no category goes to a fallback row', () => {
    const rows = salesByCategory(
      [
        line({ categories: ['Trolere', 'Oferte'], lineTotalBani: 10_000 }),
        line({ productId: 'p3', categories: [], lineTotalBani: 3_000, orderId: 'o3' }),
      ],
      'Fără categorie',
    );
    expect(rows.map((r) => [r.label, r.netBani])).toEqual([
      ['Oferte', 10_000],
      ['Trolere', 10_000],
      ['Fără categorie', 3_000],
    ]);
  });
});

describe('marginReport', () => {
  // 80 HUF per RON = 12 500 micro-RON per HUF: 8000 HUF = 100 RON = 10 000 bani
  const RATE = 12_500;
  it('compares the net sale with the converted supplier cost', () => {
    const { rows, total } = marginReport(
      [line({ quantity: 2, lineTotalBani: 30_000, supplierPriceHuf: 8000 })],
      RATE,
    );
    expect(rows[0]).toMatchObject({
      units: 2,
      netBani: 30_000,
      costBani: 20_000,
      marginBani: 10_000,
      marginPercent: 33.3,
    });
    expect(total).toMatchObject({ netBani: 30_000, costBani: 20_000, marginPercent: 33.3 });
  });
  it('units without a known cost are counted but not part of the margin', () => {
    const { rows, total } = marginReport(
      [
        line({ quantity: 1, lineTotalBani: 10_000, supplierPriceHuf: 4000 }),
        line({
          productId: 'p2',
          sku: 'B',
          quantity: 3,
          lineTotalBani: 9_000,
          supplierPriceHuf: null,
        }),
      ],
      RATE,
    );
    expect(total).toMatchObject({
      units: 1,
      netBani: 10_000,
      costBani: 5_000,
      unitsWithoutCost: 3,
    });
    expect(rows.find((r) => r.sku === 'B')).toMatchObject({
      units: 0,
      unitsWithoutCost: 3,
      marginPercent: null,
    });
  });
  it('shows a loss as a negative margin', () => {
    const { total } = marginReport([line({ lineTotalBani: 5_000, supplierPriceHuf: 8000 })], RATE);
    expect(total.marginBani).toBe(-5_000);
    expect(total.marginPercent).toBe(-100);
  });
});

describe('loyaltyLiability', () => {
  it('values the points at the configured point value', () => {
    expect(
      loyaltyLiability(
        [
          { pending: 10, available: 100, expiredUnrecorded: 0 },
          { pending: 0, available: 0, expiredUnrecorded: 5 },
          { pending: 20, available: 0, expiredUnrecorded: 0 },
        ],
        5,
      ),
    ).toEqual({
      accounts: 3,
      accountsWithBalance: 2,
      availablePoints: 100,
      pendingPoints: 30,
      expiredUnrecordedPoints: 5,
      availableBani: 500,
      pendingBani: 150,
    });
  });
});

describe('couponUsage', () => {
  it('counts the uses and adds the discounts per coupon, most used first', () => {
    expect(
      couponUsage([
        { couponId: 'c1', code: 'IARNA', orderId: 'o1', amountBani: 1000, orderTotalBani: 10_000 },
        { couponId: 'c2', code: 'BUN', orderId: 'o2', amountBani: 500, orderTotalBani: 5_000 },
        { couponId: 'c1', code: 'IARNA', orderId: 'o3', amountBani: 2000, orderTotalBani: 20_000 },
      ]),
    ).toEqual([
      { couponId: 'c1', code: 'IARNA', uses: 2, discountBani: 3000, orderTotalBani: 30_000 },
      { couponId: 'c2', code: 'BUN', uses: 1, discountBani: 500, orderTotalBani: 5_000 },
    ]);
  });
});

describe('monthlyTurnover', () => {
  const o = (at: string, total: number, status = 'CONFIRMED', over = {}) => ({
    createdAt: new Date(at),
    status,
    totalBani: total,
    refundedBani: 0,
    vatIncludedBani: 0,
    ...over,
  });
  it('sums sales per local month and keeps a running total', () => {
    const r = monthlyTurnover(
      [
        o('2026-01-31T22:30:00Z', 1_000), // 1 Feb locally
        o('2026-01-15T10:00:00Z', 500),
        o('2026-03-10T10:00:00Z', 2_000, 'DELIVERED', { refundedBani: 500, vatIncludedBani: 100 }),
        o('2026-03-11T10:00:00Z', 9_999, 'CANCELLED'),
        o('2025-12-31T10:00:00Z', 7_000),
      ],
      2026,
      TZ,
    );
    expect(r).toHaveLength(12);
    expect(r.slice(0, 4).map((m) => [m.turnoverBani, m.cumulativeBani])).toEqual([
      [500, 500],
      [1_000, 1_500],
      [1_400, 2_900],
      [0, 2_900],
    ]);
    expect(r[11]!.cumulativeBani).toBe(2_900);
  });
});
