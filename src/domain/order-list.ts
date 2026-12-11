/** Admin order list filters: parsing the URL, building it back, and day ranges (SPEC 5.5, S1.13). */
import { isOrderStatus, type OrderStatus } from './order-state';

export const ORDER_SORTS = ['newest', 'oldest', 'total_desc', 'total_asc'] as const;
export type OrderSort = (typeof ORDER_SORTS)[number];

/** "open" = orders that still need work from the operator. */
export type OrderStatusFilter = OrderStatus | 'all' | 'open';
export type OrderMethodFilter = 'CARD' | 'COD' | 'all';

export type OrderListFilters = {
  q: string;
  status: OrderStatusFilter;
  method: OrderMethodFilter;
  /** Bucharest calendar days, YYYY-MM-DD. */
  from: string | null;
  to: string | null;
  sort: OrderSort;
  page: number;
};

export const OPEN_STATUSES: readonly OrderStatus[] = [
  'NEW',
  'AWAITING_PAYMENT',
  'CONFIRMED',
  'FORWARDED',
  'SUPPLIER_CONFIRMED',
  'RETURN_IN_PROGRESS',
];

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';

const validDay = (v: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
};

export function parseOrderListParams(sp: Params): OrderListFilters {
  const status = one(sp.status);
  const method = one(sp.method);
  const sort = one(sp.sort);
  const page = Math.trunc(Number(one(sp.page)));
  return {
    q: one(sp.q).trim().slice(0, 100),
    status: status === 'open' || isOrderStatus(status) ? status : 'all',
    method: method === 'CARD' || method === 'COD' ? method : 'all',
    from: validDay(one(sp.from)),
    to: validDay(one(sp.to)),
    sort: (ORDER_SORTS as readonly string[]).includes(sort) ? (sort as OrderSort) : 'newest',
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

export function buildOrderListQuery(f: OrderListFilters, page = f.page): string {
  const q = new URLSearchParams();
  if (f.q) q.set('q', f.q);
  if (f.status !== 'all') q.set('status', f.status);
  if (f.method !== 'all') q.set('method', f.method);
  if (f.from) q.set('from', f.from);
  if (f.to) q.set('to', f.to);
  if (f.sort !== 'newest') q.set('sort', f.sort);
  if (page > 1) q.set('page', String(page));
  return q.toString();
}

/** Offset in minutes of Europe/Bucharest from UTC on the given UTC instant (EET/EEST). */
function bucharestOffsetMinutes(at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Bucharest',
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((local - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

/** UTC instant at which the Bucharest calendar day `day` begins. */
function startOfBucharestDay(day: string): Date {
  const guess = new Date(`${day}T00:00:00Z`);
  // Offset at that day's local midnight (check both candidate offsets around DST changes).
  const off = bucharestOffsetMinutes(new Date(guess.getTime() - 3 * 3_600_000));
  const start = new Date(guess.getTime() - off * 60_000);
  const off2 = bucharestOffsetMinutes(start);
  return off2 === off ? start : new Date(guess.getTime() - off2 * 60_000);
}

/** Half-open UTC range covering the Bucharest days from..to inclusive. */
export function dayRange(from: string | null, to: string | null): { gte?: Date; lt?: Date } {
  const range: { gte?: Date; lt?: Date } = {};
  if (from) range.gte = startOfBucharestDay(from);
  if (to) {
    const next = new Date(`${to}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    range.lt = startOfBucharestDay(next.toISOString().slice(0, 10));
  }
  return range;
}
