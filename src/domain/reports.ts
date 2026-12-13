// Report rules (SPEC 5.13). Pure and framework-free; money is integer, weights are integer grams.
import { localParts } from './delivery';
import { vatOfGross } from './invoicing';
import { costBani, marginPercent } from './margin';
import { addDaysIso, countsAsSale, localMidnight, turnoverBani, type SaleOrder } from './dashboard';

// ───────────── Periods ─────────────

/** "2026-11" -> the half-open UTC range of that local calendar month; null when malformed. */
export function monthRange(ym: string, timeZone: string): { from: Date; to: Date } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(ym);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const next = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  return {
    from: localMidnight(`${ym}-01`, timeZone),
    to: localMidnight(`${next}-01`, timeZone),
  };
}

export const currentMonth = (now: Date, timeZone: string): string =>
  localParts(now, timeZone).date.slice(0, 7);

/** Inclusive local dates "from".."to" -> half-open UTC range; null when malformed or reversed. */
export function dateRange(
  from: string,
  to: string,
  timeZone: string,
): { from: Date; to: Date } | null {
  const ok = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
  if (!ok(from) || !ok(to) || from > to) return null;
  return { from: localMidnight(from, timeZone), to: localMidnight(addDaysIso(to, 1), timeZone) };
}

// ───────────── EPR packaging ─────────────

export type PackagedItem = {
  sku: string;
  name: string;
  quantity: number;
  /** Per unit, as snapshotted on the order item. */
  packaging: { material: string; grams: number }[];
};

export type EprMaterialRow = { material: string; grams: number };
export type EprDetailRow = {
  sku: string;
  name: string;
  material: string;
  units: number;
  grams: number;
};
export type EprReport = {
  byMaterial: EprMaterialRow[];
  detail: EprDetailRow[];
  totalGrams: number;
  /** Units shipped whose product had no packaging data (they are missing from the totals). */
  unitsWithoutData: number;
  units: number;
};

/** 12345 g -> "12.345" kg (exact, no floating point). */
export const formatKg = (grams: number): string => {
  const g = Math.max(0, Math.trunc(grams));
  return `${Math.floor(g / 1000)}.${String(g % 1000).padStart(3, '0')}`;
};

const materialKey = (m: string) => m.trim().toLowerCase();

/** Packaging shipped, per material in grams: unit weight × shipped quantity, summed over the items. */
export function eprReport(items: readonly PackagedItem[]): EprReport {
  const totals = new Map<string, EprMaterialRow>();
  const detail = new Map<string, EprDetailRow>();
  let unitsWithoutData = 0;
  let units = 0;
  for (const it of items) {
    const qty = Math.max(0, Math.trunc(it.quantity));
    units += qty;
    const parts = it.packaging.filter((p) => p.grams > 0 && p.material.trim());
    if (parts.length === 0) {
      unitsWithoutData += qty;
      continue;
    }
    for (const p of parts) {
      const key = materialKey(p.material);
      const grams = p.grams * qty;
      const t = totals.get(key) ?? { material: p.material.trim(), grams: 0 };
      t.grams += grams;
      totals.set(key, t);
      const dKey = `${it.sku}\u0000${key}`;
      const d = detail.get(dKey) ?? {
        sku: it.sku,
        name: it.name,
        material: p.material.trim(),
        units: 0,
        grams: 0,
      };
      d.units += qty;
      d.grams += grams;
      detail.set(dKey, d);
    }
  }
  const byMaterial = [...totals.values()].sort((a, b) => a.material.localeCompare(b.material));
  return {
    byMaterial,
    detail: [...detail.values()].sort(
      (a, b) => a.sku.localeCompare(b.sku) || a.material.localeCompare(b.material),
    ),
    totalGrams: byMaterial.reduce((s, r) => s + r.grams, 0),
    unitsWithoutData,
    units,
  };
}

// ───────────── Sales and margin ─────────────

export type SaleLine = {
  orderId: string;
  productId: string | null;
  sku: string;
  name: string;
  categories: string[];
  quantity: number;
  /** After promotions, as charged (VAT included in OSS mode). */
  lineTotalBani: number;
  vatMode: string;
  vatRateBps: number;
  /** Supplier net price per unit in HUF at order time (null: unknown). */
  supplierPriceHuf: number | null;
};

/** The line without its VAT (only the OSS mode has VAT inside the prices). */
export const lineNetBani = (l: SaleLine): number =>
  l.lineTotalBani - (l.vatMode === 'OSS_RO_21' ? vatOfGross(l.lineTotalBani, l.vatRateBps) : 0);

export type SalesRow = {
  key: string;
  label: string;
  sku?: string;
  units: number;
  orders: number;
  netBani: number;
};

function group(
  lines: readonly SaleLine[],
  keysOf: (l: SaleLine) => { key: string; label: string; sku?: string }[],
): SalesRow[] {
  const rows = new Map<string, SalesRow & { orderIds: Set<string> }>();
  for (const l of lines)
    for (const k of keysOf(l)) {
      const r = rows.get(k.key) ?? { ...k, units: 0, orders: 0, netBani: 0, orderIds: new Set() };
      r.units += l.quantity;
      r.netBani += lineNetBani(l);
      r.orderIds.add(l.orderId);
      r.orders = r.orderIds.size;
      rows.set(k.key, r);
    }
  return [...rows.values()]
    .map(({ orderIds: _ids, ...r }) => r)
    .sort((a, b) => b.netBani - a.netBani || a.label.localeCompare(b.label));
}

export const salesByProduct = (lines: readonly SaleLine[]): SalesRow[] =>
  group(lines, (l) => [{ key: l.productId ?? l.sku, label: l.name, sku: l.sku }]);

/** A product in several categories counts in each of them (the category rows do not add up to the total). */
export const salesByCategory = (lines: readonly SaleLine[], uncategorised: string): SalesRow[] =>
  group(lines, (l) =>
    (l.categories.length ? l.categories : [uncategorised]).map((c) => ({ key: c, label: c })),
  );

export type MarginRow = {
  key: string;
  sku: string;
  label: string;
  /** Units with a known cost. */
  units: number;
  netBani: number;
  costBani: number;
  marginBani: number;
  marginPercent: number | null;
  unitsWithoutCost: number;
};

/**
 * Selling price (net, RON) against the supplier cost (HUF at order time, converted with the one
 * given rate; micro-RON per HUF). Units without a known cost are counted but left out of the margin.
 */
export function marginReport(
  lines: readonly SaleLine[],
  rateMicro: number,
): { rows: MarginRow[]; total: MarginRow } {
  const rows = new Map<string, MarginRow>();
  const blank = (key: string, sku: string, label: string): MarginRow => ({
    key,
    sku,
    label,
    units: 0,
    netBani: 0,
    costBani: 0,
    marginBani: 0,
    marginPercent: null,
    unitsWithoutCost: 0,
  });
  const total = blank('total', '', '');
  for (const l of lines) {
    const key = l.productId ?? l.sku;
    const r = rows.get(key) ?? blank(key, l.sku, l.name);
    const unitCost = costBani(l.supplierPriceHuf, rateMicro);
    if (unitCost === null) {
      r.unitsWithoutCost += l.quantity;
      total.unitsWithoutCost += l.quantity;
    } else {
      for (const t of [r, total]) {
        t.units += l.quantity;
        t.netBani += lineNetBani(l);
        t.costBani += unitCost * l.quantity;
      }
    }
    rows.set(key, r);
  }
  const finish = (r: MarginRow): MarginRow => ({
    ...r,
    marginBani: r.netBani - r.costBani,
    marginPercent: marginPercent(r.netBani, r.costBani || null),
  });
  return {
    rows: [...rows.values()].map(finish).sort((a, b) => b.marginBani - a.marginBani),
    total: finish(total),
  };
}

// ───────────── Loyalty liability ─────────────

export type LoyaltyLiability = {
  accounts: number;
  accountsWithBalance: number;
  availablePoints: number;
  pendingPoints: number;
  /** Points whose validity ended but the expiry job has not recorded yet. */
  expiredUnrecordedPoints: number;
  availableBani: number;
  pendingBani: number;
};

export function loyaltyLiability(
  states: readonly { pending: number; available: number; expiredUnrecorded: number }[],
  pointValueBani: number,
): LoyaltyLiability {
  const sum = (f: (s: (typeof states)[number]) => number) => states.reduce((a, s) => a + f(s), 0);
  const available = sum((s) => s.available);
  const pending = sum((s) => s.pending);
  return {
    accounts: states.length,
    accountsWithBalance: states.filter((s) => s.available + s.pending > 0).length,
    availablePoints: available,
    pendingPoints: pending,
    expiredUnrecordedPoints: sum((s) => s.expiredUnrecorded),
    availableBani: available * pointValueBani,
    pendingBani: pending * pointValueBani,
  };
}

// ───────────── Coupons ─────────────

export type CouponUse = {
  couponId: string;
  code: string;
  orderId: string;
  amountBani: number;
  orderTotalBani: number;
};
export type CouponRow = {
  couponId: string;
  code: string;
  uses: number;
  discountBani: number;
  orderTotalBani: number;
};

export function couponUsage(uses: readonly CouponUse[]): CouponRow[] {
  const rows = new Map<string, CouponRow>();
  for (const u of uses) {
    const r = rows.get(u.couponId) ?? {
      couponId: u.couponId,
      code: u.code,
      uses: 0,
      discountBani: 0,
      orderTotalBani: 0,
    };
    r.uses++;
    r.discountBani += u.amountBani;
    r.orderTotalBani += u.orderTotalBani;
    rows.set(u.couponId, r);
  }
  return [...rows.values()].sort((a, b) => b.uses - a.uses || a.code.localeCompare(b.code));
}

// ───────────── Monthly turnover (tax-threshold detail) ─────────────

export type MonthTurnover = { month: string; turnoverBani: number; cumulativeBani: number };

/** The turnover (without VAT and refunds, sales only) per local month of `year`, with the running total. */
export function monthlyTurnover(
  orders: readonly SaleOrder[],
  year: number,
  timeZone: string,
): MonthTurnover[] {
  const sums = new Array<number>(12).fill(0);
  for (const o of orders) {
    if (!countsAsSale(o)) continue;
    const [y, m] = localParts(o.createdAt, timeZone).date.split('-').map(Number) as [
      number,
      number,
    ];
    if (y === year) sums[m - 1]! += turnoverBani(o);
  }
  let cumulative = 0;
  return sums.map((turnover, i) => {
    cumulative += turnover;
    return {
      month: `${year}-${String(i + 1).padStart(2, '0')}`,
      turnoverBani: turnover,
      cumulativeBani: cumulative,
    };
  });
}
