import {
  FORWARD_MAX_ATTEMPTS,
  buildForwardPayload,
  canForward,
  forwardRetryDelayMs,
  type ForwardRefusal,
} from '@/domain/supplier';
import { prisma } from '@/server/db';
import { getSupplierAdapter } from './index';
import { recordRun } from './runs';

/** How long a running attempt owns the order; a crashed worker's claim expires after this. */
const LEASE_MS = 5 * 60_000;

export type ForwardOutcome =
  | { ok: true; externalId: string; status: 'sent' | 'sheet' }
  | {
      ok: false;
      code: ForwardRefusal | 'not_found' | 'busy' | 'conflict' | 'adapter_failed' | 'exhausted';
      error?: string;
      /** True when this was the last attempt; the order needs an operator. */
      exhausted?: boolean;
    };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

/**
 * Sends one order to the supplier through the active adapter.
 *
 * Idempotent: the order number is the key. The attempt is claimed with a conditional update (one
 * runner at a time, none once `supplierForwardedAt` is set) and the status moves CONFIRMED →
 * FORWARDED only if the order is still confirmed, so a double click, two workers or a cancel in
 * between cannot produce a second forwarding. A failure schedules the next try with exponential
 * back-off (`nextForwardAt`); after five failures the order is left for an operator.
 */
export async function forwardOrderToSupplier(
  orderId: string,
  opts: { actorId?: string | null; now?: Date } = {},
): Promise<ForwardOutcome> {
  const now = opts.now ?? new Date();
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: { orderBy: { id: 'asc' } } },
  });
  if (!order) return { ok: false, code: 'not_found' };
  const verdict = canForward(order);
  if (!verdict.ok) return { ok: false, code: verdict.reason };
  if (order.forwardAttempts >= FORWARD_MAX_ATTEMPTS) return { ok: false, code: 'exhausted' };

  const claim = await prisma.order.updateMany({
    where: {
      id: orderId,
      status: 'CONFIRMED',
      supplierForwardedAt: null,
      forwardAttempts: order.forwardAttempts,
      OR: [{ nextForwardAt: null }, { nextForwardAt: { lte: now } }],
    },
    data: {
      forwardAttempts: { increment: 1 },
      nextForwardAt: new Date(now.getTime() + LEASE_MS),
    },
  });
  if (claim.count === 0) return { ok: false, code: 'busy' };
  const attempt = order.forwardAttempts + 1;

  const actorType = opts.actorId ? 'admin' : 'system';
  const { adapter } = await getSupplierAdapter();
  try {
    const result = await adapter.forwardOrder(buildForwardPayload(order));
    const moved = await prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: { id: orderId, status: 'CONFIRMED', supplierForwardedAt: null },
        data: {
          status: 'FORWARDED',
          supplierExternalId: result.externalId,
          supplierForwardedAt: now,
          forwardError: null,
          nextForwardAt: null,
        },
      });
      if (res.count === 0) return false;
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'STATUS_CHANGE',
          fromStatus: 'CONFIRMED',
          toStatus: 'FORWARDED',
          message: `CONFIRMED → FORWARDED (${adapter.id})`,
          data: { adapter: adapter.id, externalId: result.externalId, attempt },
          actorType,
          actorId: opts.actorId ?? null,
        },
      });
      return true;
    });
    if (!moved) {
      await recordRun({
        job: 'forward-order',
        ok: false,
        error: `order ${order.number} changed while forwarding`,
        stats: { order: order.number },
      });
      return { ok: false, code: 'conflict' };
    }
    await recordRun({
      job: 'forward-order',
      ok: true,
      stats: { order: order.number, adapter: adapter.id, attempt },
    });
    return { ok: true, externalId: result.externalId, status: result.status };
  } catch (e) {
    const message = errorText(e);
    const delay = forwardRetryDelayMs(attempt);
    await prisma.order.updateMany({
      where: { id: orderId, supplierForwardedAt: null },
      data: {
        forwardError: message,
        nextForwardAt: delay === null ? null : new Date(now.getTime() + delay),
      },
    });
    await prisma.orderEvent.create({
      data: {
        orderId,
        type: 'INTEGRATION',
        message: 'forward_failed',
        data: { adapter: adapter.id, attempt, error: message, retryInMs: delay },
        actorType,
        actorId: opts.actorId ?? null,
      },
    });
    await recordRun({
      job: 'forward-order',
      ok: false,
      error: message,
      stats: { order: order.number, adapter: adapter.id, attempt },
    });
    return { ok: false, code: 'adapter_failed', error: message, exhausted: delay === null };
  }
}

/** Orders the worker should forward now: confirmed, not yet forwarded, attempts left, back-off over. */
export async function findOrdersDueForForwarding(now = new Date(), limit = 20) {
  return prisma.order.findMany({
    where: {
      status: 'CONFIRMED',
      supplierForwardedAt: null,
      forwardAttempts: { lt: FORWARD_MAX_ATTEMPTS },
      OR: [{ nextForwardAt: null }, { nextForwardAt: { lte: now } }],
      NOT: { paymentMethod: 'CARD', paymentStatus: { notIn: ['PAID', 'PARTIALLY_REFUNDED'] } },
    },
    orderBy: { createdAt: 'asc' },
    take: limit,
    select: { id: true, number: true },
  });
}

/** One worker pass: with automatic forwarding on, forward every due order. */
export async function runForwardingPass(now = new Date()) {
  const { config } = await getSupplierAdapter();
  if (!config.autoForward) return { enabled: false, forwarded: 0, failed: 0 };
  let forwarded = 0;
  let failed = 0;
  for (const o of await findOrdersDueForForwarding(now)) {
    const r = await forwardOrderToSupplier(o.id, { now });
    if (r.ok) forwarded++;
    else if (r.code === 'adapter_failed') failed++;
  }
  return { enabled: true, forwarded, failed };
}

/** An operator's explicit retry of an order whose attempts ran out (or whose back-off they will not wait for). */
export async function resetForwarding(orderId: string): Promise<boolean> {
  const res = await prisma.order.updateMany({
    where: { id: orderId, status: 'CONFIRMED', supplierForwardedAt: null },
    data: { forwardAttempts: 0, nextForwardAt: null, forwardError: null },
  });
  return res.count > 0;
}

/** Orders that used up their attempts and wait for an operator (dashboard signal). */
export async function countFailedForwards(): Promise<number> {
  return prisma.order.count({
    where: {
      status: 'CONFIRMED',
      supplierForwardedAt: null,
      forwardAttempts: { gte: FORWARD_MAX_ATTEMPTS },
    },
  });
}
