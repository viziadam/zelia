import {
  NON_SALE_STATUSES,
  PERIOD_KEYS,
  countsAsSale,
  TAX_LIMIT_DEFAULTS,
  dailySeries,
  dashboardPeriods,
  kpis,
  taxMonitor,
  turnoverBani,
  type DayPoint,
  type Kpi,
  type PeriodKey,
  type TaxLimits,
  type TaxMonitorItem,
} from '@/domain/dashboard';
import { localParts } from '@/domain/delivery';
import { availableQuantity, stockStatus } from '@/domain/stock';
import { FORWARD_MAX_ATTEMPTS } from '@/domain/supplier';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { prisma } from '@/server/db';
import { latestRates } from '@/server/fx';
import { asInt, asString, getSettings } from '@/server/settings';
import { SETTING_KEYS as K, getLimitedStockThreshold } from '@/server/store-settings';
import { countFailedForwards } from '@/server/suppliers/forward';

export async function getTaxLimits(): Promise<TaxLimits> {
  const s = await getSettings([K.taxEuDistanceEur, K.taxRoSmeRon, K.taxEuSmeEur, K.taxHufFlat]);
  const pos = (v: unknown, d: number) => {
    const n = asInt(v, d);
    return n > 0 ? n : d;
  };
  return {
    euDistanceEur: pos(s[K.taxEuDistanceEur], TAX_LIMIT_DEFAULTS.euDistanceEur),
    roSmeRon: pos(s[K.taxRoSmeRon], TAX_LIMIT_DEFAULTS.roSmeRon),
    euSmeEur: pos(s[K.taxEuSmeEur], TAX_LIMIT_DEFAULTS.euSmeEur),
    hufFlat: pos(s[K.taxHufFlat], TAX_LIMIT_DEFAULTS.hufFlat),
  };
}

/** The newest EUR/RON and HUF/RON rates of the chosen source (BNR or manual), else of any source. */
export async function getMonitorRates() {
  const fx =
    asString((await getSettings([K.fxSource]))[K.fxSource]) === 'MANUAL' ? 'manual' : 'bnr';
  const rates = await latestRates(fx);
  return rates.eurRon && rates.hufRon ? rates : await latestRates();
}

export type Todos = {
  newOrders: number;
  waitingForward: number;
  failedForwards: number;
  failedSyncs: number;
  lowStock: number;
  pendingReviews: number;
};

export type DashboardData = {
  kpis: Record<PeriodKey, Kpi>;
  series: DayPoint[];
  todos: Todos;
  monitor: {
    items: TaxMonitorItem[];
    rateDate: string | null;
    rateSource: string | null;
    /** Calendar year the monitor adds up. */
    year: number;
  };
};

/** Everything the dashboard shows; `now` is a parameter so tests can fix the day. */
export async function getDashboard(now = new Date()): Promise<DashboardData> {
  const periods = dashboardPeriods(now, SHOP_TIME_ZONE);
  const orders = await prisma.order.findMany({
    where: { createdAt: { gte: periods.year.from, lte: now } },
    select: {
      createdAt: true,
      status: true,
      totalBani: true,
      refundedBani: true,
      vatIncludedBani: true,
    },
  });

  const fallback = await getMonitorRates();
  const yearTurnover = orders.filter(countsAsSale).reduce((sum, o) => sum + turnoverBani(o), 0);

  const dayAgo = new Date(now.getTime() - 24 * 3600_000);
  const [threshold, products] = await Promise.all([
    getLimitedStockThreshold(),
    prisma.product.findMany({
      where: { status: 'ACTIVE' },
      select: { supplierStock: true, stockBuffer: true },
    }),
  ]);
  const [newOrders, waitingForward, failedForwards, failedSyncs, pendingReviews] =
    await Promise.all([
      prisma.order.count({
        where: {
          createdAt: { gte: dayAgo },
          status: { notIn: [...NON_SALE_STATUSES] },
        },
      }),
      prisma.order.count({
        where: {
          status: 'CONFIRMED',
          supplierForwardedAt: null,
          forwardAttempts: { lt: FORWARD_MAX_ATTEMPTS },
        },
      }),
      countFailedForwards(),
      prisma.integrationRun.count({ where: { status: 'ERROR', startedAt: { gte: dayAgo } } }),
      prisma.review.count({ where: { status: 'PENDING' } }),
    ]);

  return {
    kpis: Object.fromEntries(PERIOD_KEYS.map((k) => [k, kpis(orders, periods[k])])) as Record<
      PeriodKey,
      Kpi
    >,
    series: dailySeries(orders, now, SHOP_TIME_ZONE, 30),
    todos: {
      newOrders,
      waitingForward,
      failedForwards,
      failedSyncs,
      lowStock: products.filter(
        (p) =>
          stockStatus(availableQuantity(p.supplierStock, p.stockBuffer), threshold) !== 'in_stock',
      ).length,
      pendingReviews,
    },
    monitor: {
      items: taxMonitor({
        turnoverBani: yearTurnover,
        limits: await getTaxLimits(),
        eurRon: fallback.eurRon?.rate ?? null,
        hufRon: fallback.hufRon?.rate ?? null,
      }),
      rateDate: fallback.eurRon?.date.toISOString().slice(0, 10) ?? null,
      rateSource: fallback.eurRon?.source ?? null,
      year: Number(localParts(now, SHOP_TIME_ZONE).date.slice(0, 4)),
    },
  };
}
