import { DEFAULT_CARRIER } from '@/domain/order-tracking';
import type { SupplierOrderState } from '@/domain/shoprenter';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';
import { changeOrderStatus } from '@/server/admin/orders';
import { getShoprenterSetup, getSupplierAdapter } from '@/server/suppliers';
import { applyFeedRows, type FeedSyncStats } from './feed-sync';
import { ensureSupplierConnection, recordRun } from './runs';

export const SHOPRENTER_SYNC_JOB = 'shoprenter-sync';
export const SHOPRENTER_STATUS_JOB = 'shoprenter-status';
export const SHOPRENTER_WEBHOOK_JOB = 'shoprenter-webhook';
/** Forwarded orders are asked about every 10 minutes (the webhook usually tells sooner). */
export const STATUS_POLL_MS = 10 * 60_000;
const STATUS_BATCH = 40;
const OPEN_STATUSES = ['FORWARDED', 'SUPPLIER_CONFIRMED'] as const;
/** Only orders this adapter forwarded: after a mode switch, older manual or e-mail orders are not ours to ask about. */
const forwardedViaShoprenter: Prisma.OrderWhereInput = {
  events: {
    some: { toStatus: 'FORWARDED', data: { path: ['adapter'], equals: 'shoprenter' } },
  },
};

export type ShoprenterSyncResult =
  | { ok: true; stats: FeedSyncStats; unmatched: string[]; missing: string[] }
  | { ok: false; code: string };

/**
 * Pulls stock and the supplier price of every product that has a supplier SKU from the Shoprenter
 * API (there is no webhook for products) and applies them like a feed run: matches by supplier
 * SKU, lists unknown and missing ones, never writes anything when the call fails or answers empty.
 */
export async function runShoprenterSync(now = new Date()): Promise<ShoprenterSyncResult> {
  const { adapter } = await getSupplierAdapter();
  if (adapter.id !== 'shoprenter' || !adapter.fetchStock || !adapter.fetchPrices) {
    await recordRun({ job: SHOPRENTER_SYNC_JOB, ok: false, error: 'not_active' });
    return { ok: false, code: 'not_active' };
  }
  const { config } = await getShoprenterSetup();
  const mapped = await prisma.product.findMany({
    where: { supplierSku: { not: null } },
    select: { supplierSku: true },
  });
  const skus = [...new Set(mapped.map((p) => p.supplierSku!))];
  if (skus.length === 0) {
    await recordRun({ job: SHOPRENTER_SYNC_JOB, ok: false, error: 'no_mapped_products' });
    return { ok: false, code: 'no_mapped_products' };
  }
  let stock, prices;
  try {
    stock = await adapter.fetchStock(skus);
    prices = await adapter.fetchPrices(skus);
  } catch (e) {
    const code = e instanceof Error ? e.message.slice(0, 60) : 'error';
    await recordRun({ job: SHOPRENTER_SYNC_JOB, ok: false, error: code });
    return { ok: false, code };
  }
  if (stock.length === 0) {
    // The shop answered but knows none of our SKUs: more likely a wrong mapping than an empty shop.
    await recordRun({ job: SHOPRENTER_SYNC_JOB, ok: false, error: 'empty_feed' });
    return { ok: false, code: 'empty_feed' };
  }
  const priceOf = new Map(prices.map((p) => [p.sku, p.priceHuf]));
  const rows = stock.map((s) => ({
    sku: s.sku,
    quantity: s.quantity,
    priceHuf: priceOf.get(s.sku) ?? null,
  }));
  const applied = await applyFeedRows(
    rows,
    { priceKind: config.priceKind, missingAsZero: false },
    now,
  );
  const stats: FeedSyncStats = { ...applied.stats, errors: 0 };
  await recordRun({
    job: SHOPRENTER_SYNC_JOB,
    ok: true,
    stats,
    logs: applied.missing.length
      ? [{ level: 'warn', message: 'missing', data: { skus: applied.missing } }]
      : [],
  });
  return { ok: true, stats, unmatched: applied.unmatched, missing: applied.missing };
}

/** The worker's call: only in Shoprenter mode and once the configured interval has passed. */
export async function runShoprenterSyncIfDue(
  now = new Date(),
): Promise<ShoprenterSyncResult | null> {
  const { config: supplier } = await getSupplierAdapter();
  if (supplier.adapterId !== 'shoprenter') return null;
  const { config } = await getShoprenterSetup();
  const conn = await ensureSupplierConnection();
  const last = await prisma.integrationRun.findFirst({
    where: { connectionId: conn.id, job: SHOPRENTER_SYNC_JOB },
    orderBy: { startedAt: 'desc' },
    select: { startedAt: true },
  });
  if (last && now.getTime() - last.startedAt.getTime() < config.intervalMinutes * 60_000)
    return null;
  return runShoprenterSync(now);
}

export type OrderStateOutcome =
  'shipped' | 'cancelled_flagged' | 'unchanged' | 'skipped' | 'refused';

/**
 * Applies what the supplier reports to our order. Shipped (with a tracking number) moves the order
 * to SHIPPED as the system, which also e-mails the customer; a supplier-side cancellation is only
 * flagged on the order for an operator (a customer's order is never cancelled by a remote system).
 */
export async function applySupplierOrderState(
  orderId: string,
  state: SupplierOrderState,
): Promise<OrderStateOutcome> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || !(OPEN_STATUSES as readonly string[]).includes(order.status)) return 'skipped';
  if (state.kind === 'shipped') {
    const r = await changeOrderStatus(null, orderId, 'SHIPPED', {
      trackingNumber: state.trackingNumber,
      // The supplier ships with GLS; its `shippingMethodName` is a shop method, not a carrier name.
      carrier: DEFAULT_CARRIER,
      trackingUrl: '',
    });
    return r.ok ? 'shipped' : 'refused';
  }
  if (state.kind === 'cancelled') {
    const flagged = await prisma.orderEvent.findFirst({
      where: { orderId, message: 'supplier_cancelled' },
    });
    if (flagged) return 'unchanged';
    await prisma.orderEvent.create({
      data: {
        orderId,
        type: 'INTEGRATION',
        message: 'supplier_cancelled',
        data: { status: state.status } as Prisma.InputJsonValue,
        actorType: 'system',
      },
    });
    return 'cancelled_flagged';
  }
  return 'unchanged';
}

export type StatusPollResult = {
  checked: number;
  shipped: number;
  flagged: number;
  errors: number;
};

/** Asks the supplier about forwarded orders that are not shipped yet (oldest first, a batch per pass). */
export async function pollSupplierOrderStatuses(
  now = new Date(),
  opts: { force?: boolean } = {},
): Promise<StatusPollResult | null> {
  const { adapter } = await getSupplierAdapter();
  if (adapter.id !== 'shoprenter' || !adapter.fetchOrderStatus) return null;
  const conn = await ensureSupplierConnection();
  if (!opts.force) {
    const last = await prisma.integrationRun.findFirst({
      where: { connectionId: conn.id, job: SHOPRENTER_STATUS_JOB },
      orderBy: { startedAt: 'desc' },
      select: { startedAt: true },
    });
    if (last && now.getTime() - last.startedAt.getTime() < STATUS_POLL_MS) return null;
  }
  const orders = await prisma.order.findMany({
    where: {
      status: { in: [...OPEN_STATUSES] },
      supplierExternalId: { not: null },
      ...forwardedViaShoprenter,
    },
    orderBy: { supplierForwardedAt: 'asc' },
    take: STATUS_BATCH,
    select: { id: true, number: true, supplierExternalId: true },
  });
  if (orders.length === 0) return null;
  const result: StatusPollResult = { checked: 0, shipped: 0, flagged: 0, errors: 0 };
  let lastError: string | null = null;
  for (const o of orders) {
    result.checked++;
    try {
      const state = await adapter.fetchOrderStatus(o.supplierExternalId!);
      const outcome = await applySupplierOrderState(o.id, state);
      if (outcome === 'shipped') result.shipped++;
      if (outcome === 'cancelled_flagged') result.flagged++;
    } catch (e) {
      result.errors++;
      lastError = e instanceof Error ? e.message.slice(0, 60) : 'error';
    }
  }
  await recordRun({
    job: SHOPRENTER_STATUS_JOB,
    ok: result.errors === 0,
    stats: result,
    error: lastError,
  });
  return result;
}

export type WebhookOutcome =
  | { ok: true; events: number; shipped: number }
  | { ok: false; code: 'unavailable' | 'invalid_secret' };

/**
 * The Shoprenter webhook (`order_confirm`, `order_status_change`). The body is not trusted for
 * anything but "this order changed": the state is fetched from the API, so a forged or replayed
 * call cannot ship an order, and processing the same event twice does nothing the second time.
 */
export async function handleShoprenterWebhook(req: Request): Promise<WebhookOutcome> {
  const { adapter } = await getSupplierAdapter();
  if (adapter.id !== 'shoprenter' || !adapter.handleWebhook || !adapter.fetchOrderStatus)
    return { ok: false, code: 'unavailable' };
  let events;
  try {
    events = await adapter.handleWebhook(req);
  } catch (e) {
    if (e instanceof Error && e.message === 'invalid_secret')
      return { ok: false, code: 'invalid_secret' };
    throw e;
  }
  let shipped = 0;
  let errors = 0;
  for (const ev of events.slice(0, 20)) {
    const order = await prisma.order.findFirst({
      where: { supplierExternalId: ev.externalId, ...forwardedViaShoprenter },
      select: { id: true },
    });
    if (!order) continue;
    try {
      const state = await adapter.fetchOrderStatus(ev.externalId);
      if ((await applySupplierOrderState(order.id, state)) === 'shipped') shipped++;
    } catch {
      errors++; // the next poll picks the order up
    }
  }
  if (events.length)
    await recordRun({
      job: SHOPRENTER_WEBHOOK_JOB,
      ok: errors === 0,
      stats: { events: events.length, shipped, errors },
    });
  return { ok: true, events: events.length, shipped };
}
