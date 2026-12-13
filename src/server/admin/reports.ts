import type { Prisma } from '@/generated/prisma/client';
import {
  NON_SALE_STATUSES,
  TAX_LIMIT_DEFAULTS,
  taxMonitor,
  type TaxMonitorItem,
} from '@/domain/dashboard';
import { ledgerState } from '@/domain/loyalty';
import {
  couponUsage,
  eprReport,
  formatKg,
  loyaltyLiability,
  marginReport,
  monthlyTurnover,
  salesByCategory,
  salesByProduct,
  type SaleLine,
} from '@/domain/reports';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { prisma } from '@/server/db';
import { getCodReport } from '@/server/admin/cod';
import { getMonitorRates, getTaxLimits } from '@/server/admin/dashboard';
import { getPricingSettings } from '@/server/admin/pricing-settings';
import { loadLoyaltyConfig } from '@/server/loyalty';

export type Range = { from: Date; to: Date };
const SALE = { notIn: [...NON_SALE_STATUSES] };

type Names = { locale: string; name: string }[];
const pickName = (names: Names, locale: string): string =>
  (names.find((n) => n.locale === locale) ?? names.find((n) => n.locale === 'ro') ?? names[0])
    ?.name ?? '';

/** Items of the orders placed in the range that count as sales, with the category names of the product. */
export async function loadSaleLines(range: Range, locale: string): Promise<SaleLine[]> {
  const items = await prisma.orderItem.findMany({
    where: { order: { createdAt: { gte: range.from, lt: range.to }, status: SALE } },
    select: {
      orderId: true,
      productId: true,
      sku: true,
      name: true,
      quantity: true,
      lineTotalBani: true,
      supplierPriceHuf: true,
      order: { select: { vatMode: true, vatRateBps: true } },
      product: {
        select: {
          categories: {
            select: {
              category: { select: { translations: { select: { locale: true, name: true } } } },
            },
          },
        },
      },
    },
  });
  return items.map((i) => ({
    orderId: i.orderId,
    productId: i.productId,
    sku: i.sku,
    name: i.name,
    categories: (i.product?.categories ?? [])
      .map((c) => pickName(c.category.translations, locale))
      .filter(Boolean),
    quantity: i.quantity,
    lineTotalBani: i.lineTotalBani,
    vatMode: i.order.vatMode,
    vatRateBps: i.order.vatRateBps,
    supplierPriceHuf: i.supplierPriceHuf,
  }));
}

export async function getSalesReport(range: Range, locale: string, uncategorised: string) {
  const lines = await loadSaleLines(range, locale);
  const byProduct = salesByProduct(lines);
  return {
    byProduct,
    byCategory: salesByCategory(lines, uncategorised),
    totals: {
      orders: new Set(lines.map((l) => l.orderId)).size,
      units: byProduct.reduce((s, r) => s + r.units, 0),
      netBani: byProduct.reduce((s, r) => s + r.netBani, 0),
    },
  };
}

export async function getMarginReport(range: Range, locale: string) {
  const [lines, pricing] = await Promise.all([loadSaleLines(range, locale), getPricingSettings()]);
  return { ...marginReport(lines, pricing.rateMicro), rateMicro: pricing.rateMicro };
}

/** Packaging of the orders shipped in the range, from the snapshot stored on each order item. */
export async function getEprReport(range: Range) {
  const items = await prisma.orderItem.findMany({
    where: {
      order: { shippedAt: { gte: range.from, lt: range.to }, status: { not: 'CANCELLED' } },
    },
    select: { sku: true, name: true, quantity: true, packagingSnapshot: true },
  });
  return eprReport(
    items.map((i) => ({
      sku: i.sku,
      name: i.name,
      quantity: i.quantity,
      packaging: (Array.isArray(i.packagingSnapshot) ? i.packagingSnapshot : []).flatMap((p) => {
        const x = p as { material?: unknown; grams?: unknown };
        return typeof x.material === 'string' && typeof x.grams === 'number'
          ? [{ material: x.material, grams: Math.trunc(x.grams) }]
          : [];
      }),
    })),
  );
}

export async function getLoyaltyReport(now = new Date()) {
  const [entries, cfg, accounts] = await Promise.all([
    prisma.loyaltyLedgerEntry.findMany({
      select: {
        accountId: true,
        type: true,
        points: true,
        orderId: true,
        availableAt: true,
        expiresAt: true,
        createdAt: true,
      },
    }),
    loadLoyaltyConfig(),
    prisma.loyaltyAccount.count(),
  ]);
  const byAccount = new Map<string, typeof entries>();
  for (const e of entries) byAccount.set(e.accountId, [...(byAccount.get(e.accountId) ?? []), e]);
  const states = [...byAccount.values()].map((list) => ledgerState(list, now));
  const report = loyaltyLiability(states, cfg.pointValueBani);
  // accounts without any entry still count as accounts
  return {
    ...report,
    accounts: Math.max(accounts, report.accounts),
    pointValueBani: cfg.pointValueBani,
    enabled: cfg.enabled,
  };
}

export async function getCouponReport(range: Range) {
  const rows = await prisma.couponRedemption.findMany({
    where: { createdAt: { gte: range.from, lt: range.to } },
    select: {
      couponId: true,
      orderId: true,
      amountBani: true,
      coupon: { select: { code: true } },
      order: { select: { totalBani: true } },
    },
  });
  return couponUsage(
    rows.map((r) => ({
      couponId: r.couponId,
      code: r.coupon.code,
      orderId: r.orderId,
      amountBani: r.amountBani,
      orderTotalBani: r.order.totalBani,
    })),
  );
}

export type TaxMonthRow = {
  month: string;
  turnoverBani: number;
  cumulativeBani: number;
  items: TaxMonitorItem[];
};

/** Turnover per month of the year, and where the running total stands against each limit. */
export async function getTaxMonthlyReport(
  year: number,
): Promise<{ rows: TaxMonthRow[]; rateDate: string | null }> {
  const from = new Date(Date.UTC(year - 1, 11, 30));
  const to = new Date(Date.UTC(year + 1, 0, 2));
  const where: Prisma.OrderWhereInput = { createdAt: { gte: from, lt: to } };
  const [orders, limits, rates] = await Promise.all([
    prisma.order.findMany({
      where,
      select: {
        createdAt: true,
        status: true,
        totalBani: true,
        refundedBani: true,
        vatIncludedBani: true,
      },
    }),
    getTaxLimits(),
    getMonitorRates(),
  ]);
  const months = monthlyTurnover(orders, year, SHOP_TIME_ZONE);
  return {
    rateDate: rates.eurRon?.date.toISOString().slice(0, 10) ?? null,
    rows: months.map((m) => ({
      ...m,
      items: taxMonitor({
        turnoverBani: m.cumulativeBani,
        limits: limits ?? TAX_LIMIT_DEFAULTS,
        eurRon: rates.eurRon?.rate ?? null,
        hufRon: rates.hufRon?.rate ?? null,
      }),
    })),
  };
}

// ───────────── CSV rows (English headers: the files go to accountants and the representative) ─────────────

const dec = (bani: number) =>
  `${bani < 0 ? '-' : ''}${Math.floor(Math.abs(bani) / 100)}.${String(Math.abs(bani) % 100).padStart(2, '0')}`;

export type CsvReport =
  'sales' | 'sales-categories' | 'margin' | 'epr' | 'epr-detail' | 'coupons' | 'cod';
export const CSV_REPORTS: readonly CsvReport[] = [
  'sales',
  'sales-categories',
  'margin',
  'epr',
  'epr-detail',
  'coupons',
  'cod',
];

export async function reportCsvRows(
  report: CsvReport,
  range: Range,
  locale: string,
  uncategorised: string,
): Promise<string[][]> {
  switch (report) {
    case 'sales':
    case 'sales-categories': {
      const s = await getSalesReport(range, locale, uncategorised);
      const rows = report === 'sales' ? s.byProduct : s.byCategory;
      return [
        report === 'sales'
          ? ['sku', 'product', 'units', 'orders', 'net_revenue_ron']
          : ['category', 'units', 'orders', 'net_revenue_ron'],
        ...rows.map((r) =>
          report === 'sales'
            ? [r.sku ?? '', r.label, String(r.units), String(r.orders), dec(r.netBani)]
            : [r.label, String(r.units), String(r.orders), dec(r.netBani)],
        ),
      ];
    }
    case 'margin': {
      const m = await getMarginReport(range, locale);
      return [
        [
          'sku',
          'product',
          'units',
          'net_revenue_ron',
          'supplier_cost_ron',
          'margin_ron',
          'margin_percent',
          'units_without_cost',
        ],
        ...[...m.rows, { ...m.total, sku: '', label: 'TOTAL' }].map((r) => [
          r.sku,
          r.label,
          String(r.units),
          dec(r.netBani),
          dec(r.costBani),
          dec(r.marginBani),
          r.marginPercent === null ? '' : r.marginPercent.toFixed(1),
          String(r.unitsWithoutCost),
        ]),
      ];
    }
    case 'epr': {
      const e = await getEprReport(range);
      return [
        ['material', 'grams', 'kg'],
        ...e.byMaterial.map((r) => [r.material, String(r.grams), formatKg(r.grams)]),
        ['TOTAL', String(e.totalGrams), formatKg(e.totalGrams)],
      ];
    }
    case 'epr-detail': {
      const e = await getEprReport(range);
      return [
        ['sku', 'product', 'material', 'units', 'grams', 'kg'],
        ...e.detail.map((r) => [
          r.sku,
          r.name,
          r.material,
          String(r.units),
          String(r.grams),
          formatKg(r.grams),
        ]),
      ];
    }
    case 'cod': {
      const { rows } = await getCodReport(range, 'all');
      return [
        [
          'order_number',
          'delivered_on',
          'customer',
          'tracking_number',
          'total_ron',
          'status',
          'received_on',
        ],
        ...rows.map((r) => [
          String(r.number),
          r.deliveredAt?.toISOString().slice(0, 10) ?? '',
          r.name,
          r.trackingNumber ?? '',
          dec(r.totalBani),
          r.settlement,
          r.receivedAt?.toISOString().slice(0, 10) ?? '',
        ]),
      ];
    }
    case 'coupons': {
      const c = await getCouponReport(range);
      return [
        ['code', 'uses', 'discount_ron', 'order_total_ron'],
        ...c.map((r) => [r.code, String(r.uses), dec(r.discountBani), dec(r.orderTotalBani)]),
      ];
    }
  }
}
