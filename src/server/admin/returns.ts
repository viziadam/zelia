import type { Prisma } from '@/generated/prisma/client';
import {
  canRequestReturn,
  canReturnTransition,
  checkReturnRefund,
  isOpenReturn,
  returnableQuantities,
  suggestedRefundBani,
  validateReturn,
  type ReturnErrors,
  type ReturnInput,
  type ReturnStatus,
} from '@/domain/rma';
import { canTransition, type OrderStatus } from '@/domain/order-state';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { revertPointsForRefund } from '@/server/loyalty';
import { refundOrder } from '@/server/admin/orders';

export const RETURN_PAGE_SIZE = 25;

export type ReturnFailure =
  | { code: 'not_found' }
  | { code: 'conflict' }
  | { code: 'order_not_returnable' }
  | { code: 'invalid'; errors: ReturnErrors }
  | { code: 'transition_not_allowed' }
  | { code: 'wrong_status' }
  | { code: 'refund_invalid'; reason: 'invalid_amount' | 'exceeds' | 'not_refundable' }
  | { code: 'provider_unavailable' }
  | { code: 'provider_error' };
export type ReturnResult<T = object> = ({ ok: true } & T) | ({ ok: false } & ReturnFailure);

/** Serialises everything that changes one order's returns and status. */
async function lockOrder(tx: Prisma.TransactionClient, orderId: string): Promise<void> {
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
}

/** With no return left to work on, an order that was waiting on returns is a delivered order again. */
async function settleOrder(
  tx: Prisma.TransactionClient,
  orderId: string,
  adminId: string,
): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.status !== 'RETURN_IN_PROGRESS') return;
  const open = await tx.returnRequest.count({
    where: { orderId, status: { in: ['REQUESTED', 'APPROVED', 'RECEIVED'] } },
  });
  if (open > 0) return;
  const res = await tx.order.updateMany({
    where: { id: orderId, status: 'RETURN_IN_PROGRESS' },
    data: { status: 'DELIVERED' },
  });
  if (res.count === 0) return;
  await tx.orderEvent.create({
    data: {
      orderId,
      type: 'STATUS_CHANGE',
      fromStatus: 'RETURN_IN_PROGRESS',
      toStatus: 'DELIVERED',
      message: 'RETURN_IN_PROGRESS → DELIVERED',
      actorType: 'admin',
      actorId: adminId,
    },
  });
}

const CLAIMING: ReturnStatus[] = ['REQUESTED', 'APPROVED', 'RECEIVED', 'REFUNDED'];

// ───────────── Reading ─────────────

export type ReturnListFilters = { status: ReturnStatus | null; q: string; page: number };

export async function listReturns(f: ReturnListFilters) {
  const number = /^#?(\d{1,9})$/.exec(f.q.trim());
  const where: Prisma.ReturnRequestWhereInput = {
    ...(f.status ? { status: f.status } : {}),
    ...(f.q.trim()
      ? {
          order: number
            ? { number: Number(number[1]) }
            : {
                OR: [
                  { email: { contains: f.q.trim(), mode: 'insensitive' } },
                  { shipLastName: { contains: f.q.trim(), mode: 'insensitive' } },
                  { shipFirstName: { contains: f.q.trim(), mode: 'insensitive' } },
                ],
              },
        }
      : {}),
  };
  const [rows, total, grouped] = await Promise.all([
    prisma.returnRequest.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (Math.max(1, f.page) - 1) * RETURN_PAGE_SIZE,
      take: RETURN_PAGE_SIZE,
      include: {
        order: {
          select: { number: true, email: true, shipFirstName: true, shipLastName: true },
        },
        items: { select: { quantity: true } },
      },
    }),
    prisma.returnRequest.count({ where }),
    prisma.returnRequest.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const counts: Record<ReturnStatus, number> = {
    REQUESTED: 0,
    APPROVED: 0,
    RECEIVED: 0,
    REFUNDED: 0,
    REJECTED: 0,
  };
  for (const g of grouped) counts[g.status] = g._count._all;
  return { rows, total, counts };
}

export async function getReturnDetail(id: string) {
  const ret = await prisma.returnRequest.findUnique({
    where: { id },
    include: {
      order: { include: { customer: { select: { id: true, anonymizedAt: true } } } },
      items: { include: { orderItem: true } },
    },
  });
  if (!ret) return null;
  const remaining = Math.max(0, ret.order.totalBani - ret.order.refundedBani);
  const suggested = suggestedRefundBani(
    ret.items.map((i) => ({
      quantity: i.orderItem.quantity,
      lineTotalBani: i.orderItem.lineTotalBani,
      returnQuantity: i.quantity,
    })),
    remaining,
  );
  const ledger = ret.order.customerId
    ? await prisma.loyaltyLedgerEntry.findMany({
        where: { orderId: ret.orderId, account: { customerId: ret.order.customerId } },
        select: { type: true, points: true },
      })
    : [];
  const sum = (type: string) =>
    ledger.filter((e) => e.type === type).reduce((s, e) => s + e.points, 0);
  return {
    ret,
    remainingBani: remaining,
    suggestedBani: suggested,
    points: {
      earned: sum('EARN_PENDING') + sum('EARN_AVAILABLE'),
      reverted: -sum('REVERT'),
    },
  };
}
export type ReturnDetail = NonNullable<Awaited<ReturnType<typeof getReturnDetail>>>;

/** Lines of an order with how many units can still be returned (for the "new return" form). */
export async function returnFormData(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      items: {
        orderBy: { id: 'asc' },
        select: { id: true, name: true, variantLabel: true, sku: true, quantity: true },
      },
      returns: {
        where: { status: { in: CLAIMING } },
        select: { items: { select: { orderItemId: true, quantity: true } } },
      },
    },
  });
  if (!order) return null;
  const left = returnableQuantities(
    order.items.map((i) => ({ orderItemId: i.id, quantity: i.quantity })),
    order.returns.flatMap((r) => r.items),
  );
  return {
    canRequest: canRequestReturn(order.status),
    lines: order.items.map((i) => ({ ...i, returnable: left.get(i.id) ?? 0 })),
  };
}

export async function returnsForOrder(orderId: string) {
  return prisma.returnRequest.findMany({
    where: { orderId },
    orderBy: { createdAt: 'desc' },
    select: { id: true, status: true, reason: true, refundBani: true, createdAt: true },
  });
}

// ───────────── Changes ─────────────

export async function createReturn(
  adminId: string,
  orderId: string,
  input: ReturnInput,
): Promise<ReturnResult<{ id: string }>> {
  const exists = await prisma.order.findUnique({ where: { id: orderId }, select: { id: true } });
  if (!exists) return { ok: false, code: 'not_found' };

  const outcome = await prisma.$transaction(async (tx): Promise<ReturnResult<{ id: string }>> => {
    await lockOrder(tx, orderId);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        items: { select: { id: true, quantity: true } },
        returns: {
          where: { status: { in: CLAIMING } },
          select: { items: { select: { orderItemId: true, quantity: true } } },
        },
      },
    });
    if (!canRequestReturn(order.status)) return { ok: false, code: 'order_not_returnable' };
    const left = returnableQuantities(
      order.items.map((i) => ({ orderItemId: i.id, quantity: i.quantity })),
      order.returns.flatMap((r) => r.items),
    );
    // Only lines of this order can be returned.
    const known = Object.fromEntries(
      Object.entries(input.quantities).filter(([id]) => order.items.some((i) => i.id === id)),
    );
    const check = validateReturn({ ...input, quantities: known }, left);
    if (!check.ok) return { ok: false, code: 'invalid', errors: check.errors };

    const created = await tx.returnRequest.create({
      data: {
        orderId,
        reason: check.reason,
        note: check.note,
        items: {
          create: check.items.map((i) => ({ orderItemId: i.orderItemId, quantity: i.quantity })),
        },
      },
    });
    if (order.status === 'DELIVERED') {
      const res = await tx.order.updateMany({
        where: { id: orderId, status: 'DELIVERED' },
        data: { status: 'RETURN_IN_PROGRESS' },
      });
      if (res.count === 0) return { ok: false, code: 'conflict' };
      await tx.orderEvent.create({
        data: {
          orderId,
          type: 'STATUS_CHANGE',
          fromStatus: 'DELIVERED',
          toStatus: 'RETURN_IN_PROGRESS',
          message: 'DELIVERED → RETURN_IN_PROGRESS',
          actorType: 'admin',
          actorId: adminId,
        },
      });
    }
    await tx.orderEvent.create({
      data: {
        orderId,
        type: 'NOTE',
        message: 'return_requested',
        data: { returnId: created.id, units: check.items.reduce((s, i) => s + i.quantity, 0) },
        actorType: 'admin',
        actorId: adminId,
      },
    });
    return { ok: true, id: created.id };
  });
  if (!outcome.ok) return outcome;
  await writeAudit({
    adminUserId: adminId,
    action: 'return.create',
    entityType: 'ReturnRequest',
    entityId: outcome.id,
    after: { orderId, reason: input.reason.trim() },
  });
  return outcome;
}

const EVENT_FOR: Record<'APPROVED' | 'RECEIVED' | 'REJECTED', string> = {
  APPROVED: 'return_approved',
  RECEIVED: 'return_received',
  REJECTED: 'return_rejected',
};

/** Approve, mark received or reject. Refunding has its own action. */
export async function changeReturnStatus(
  adminId: string,
  id: string,
  to: ReturnStatus,
): Promise<ReturnResult> {
  const ret = await prisma.returnRequest.findUnique({ where: { id } });
  if (!ret) return { ok: false, code: 'not_found' };
  if (to !== 'APPROVED' && to !== 'RECEIVED' && to !== 'REJECTED')
    return { ok: false, code: 'transition_not_allowed' };
  if (!canReturnTransition(ret.status, to)) return { ok: false, code: 'transition_not_allowed' };

  const ok = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, ret.orderId);
    const res = await tx.returnRequest.updateMany({
      where: { id, status: ret.status },
      data: { status: to },
    });
    if (res.count === 0) return false;
    await tx.orderEvent.create({
      data: {
        orderId: ret.orderId,
        type: 'NOTE',
        message: EVENT_FOR[to],
        data: { returnId: id },
        actorType: 'admin',
        actorId: adminId,
      },
    });
    if (!isOpenReturn(to)) await settleOrder(tx, ret.orderId, adminId);
    return true;
  });
  if (!ok) return { ok: false, code: 'conflict' };
  await writeAudit({
    adminUserId: adminId,
    action: 'return.status',
    entityType: 'ReturnRequest',
    entityId: id,
    before: { status: ret.status },
    after: { status: to },
  });
  return { ok: true };
}

/**
 * Pays the refund of a received return and takes the points back. A card payment is refunded through
 * the payment adapter (the order's own refund rules apply); for cash on delivery the operator pays
 * the money out by hand and this records it. Then the order's earned loyalty points are revoked in
 * proportion to what has been refunded so far.
 */
export async function refundReturn(
  adminId: string,
  id: string,
  amountBani: number,
): Promise<ReturnResult<{ pointsReverted: number }>> {
  const ret = await prisma.returnRequest.findUnique({
    where: { id },
    include: { order: true },
  });
  if (!ret) return { ok: false, code: 'not_found' };
  if (ret.status !== 'RECEIVED') return { ok: false, code: 'wrong_status' };
  const order = ret.order;
  const remaining = Math.max(0, order.totalBani - order.refundedBani);
  const check = checkReturnRefund(amountBani, remaining);
  if (!check.ok) return { ok: false, code: 'refund_invalid', reason: check.code };

  const isCard = order.paymentMethod === 'CARD';
  if (isCard) {
    const r = await refundOrder(adminId, order.id, amountBani);
    if (!r.ok) {
      if (r.code === 'refund_invalid')
        return { ok: false, code: 'refund_invalid', reason: r.reason };
      if (r.code === 'provider_unavailable' || r.code === 'provider_error')
        return { ok: false, code: r.code };
      return { ok: false, code: 'conflict' };
    }
  }

  const done = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, order.id);
    const claimed = await tx.returnRequest.updateMany({
      where: { id, status: 'RECEIVED' },
      data: { status: 'REFUNDED', refundBani: amountBani, refundedAt: new Date() },
    });
    if (claimed.count === 0) return null;

    if (!isCard) {
      // Cash on delivery: the payout happens outside the shop; record it on the order.
      const upd = await tx.order.updateMany({
        where: { id: order.id, refundedBani: order.refundedBani },
        data: { refundedBani: order.refundedBani + amountBani },
      });
      if (upd.count === 0) throw new Error('order changed while refunding');
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: 'PAYMENT',
          message: 'refunded_manual',
          data: { amountBani, refundedBani: order.refundedBani + amountBani, returnId: id },
          actorType: 'admin',
          actorId: adminId,
        },
      });
    }
    const fresh = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
    const full = fresh.refundedBani >= fresh.totalBani;
    if (
      !isCard &&
      full &&
      fresh.status === 'RETURN_IN_PROGRESS' &&
      canTransition(
        {
          status: fresh.status as OrderStatus,
          paymentMethod: 'COD',
          paymentStatus: fresh.paymentStatus,
          totalBani: fresh.totalBani,
          refundedBani: fresh.refundedBani,
        },
        'REFUNDED',
      ).ok
    ) {
      await tx.order.update({ where: { id: order.id }, data: { status: 'REFUNDED' } });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: 'STATUS_CHANGE',
          fromStatus: 'RETURN_IN_PROGRESS',
          toStatus: 'REFUNDED',
          message: 'RETURN_IN_PROGRESS → REFUNDED',
          actorType: 'admin',
          actorId: adminId,
        },
      });
    }
    const pointsReverted = await revertPointsForRefund(
      tx,
      order.id,
      { refundedBani: fresh.refundedBani, totalBani: fresh.totalBani },
      'order_returned',
    );
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        type: 'NOTE',
        message: 'return_refunded',
        data: { returnId: id, amountBani, pointsReverted },
        actorType: 'admin',
        actorId: adminId,
      },
    });
    await settleOrder(tx, order.id, adminId);
    return { pointsReverted };
  });
  if (!done) return { ok: false, code: 'conflict' };
  await writeAudit({
    adminUserId: adminId,
    action: 'return.refund',
    entityType: 'ReturnRequest',
    entityId: id,
    before: { status: 'RECEIVED' },
    after: { status: 'REFUNDED', refundBani: amountBani, pointsReverted: done.pointsReverted },
  });
  return { ok: true, pointsReverted: done.pointsReverted };
}
