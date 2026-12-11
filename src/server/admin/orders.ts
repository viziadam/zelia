import type { Prisma } from '@/generated/prisma/client';
import { toCsv } from '@/domain/csv';
import { formatMoney } from '@/domain/money';
import { dayRange, OPEN_STATUSES, type OrderListFilters } from '@/domain/order-list';
import {
  availableTransitions,
  canTransition,
  decideRefund,
  needsRefundAfterCancel,
  refundableBani,
  type OrderStateInput,
  type OrderStatus,
  type TransitionRefusal,
} from '@/domain/order-state';
import { validateTracking, type TrackingErrors, type TrackingInput } from '@/domain/order-tracking';
import type { OrderEmailKind } from '@/domain/order-email';
import { writeAudit } from '@/server/audit';
import { onOrderDelivered, reverseOrderPoints } from '@/server/loyalty';
import { prisma } from '@/server/db';
import { sendOrderEmail, type SendResult } from '@/server/email/send-order-email';
import { getPaymentProvider } from '@/server/payments';

export const ORDER_PAGE_SIZE = 25;
export const EXPORT_LIMIT = 5000;
export const MAX_NOTE = 2000;

// ───────────── List ─────────────

export function orderWhere(f: OrderListFilters): Prisma.OrderWhereInput {
  const and: Prisma.OrderWhereInput[] = [];
  if (f.status === 'open') and.push({ status: { in: [...OPEN_STATUSES] } });
  else if (f.status !== 'all') and.push({ status: f.status });
  if (f.method !== 'all') and.push({ paymentMethod: f.method });
  const range = dayRange(f.from, f.to);
  if (range.gte || range.lt) and.push({ placedAt: range });
  if (f.q) {
    const text = f.q;
    const or: Prisma.OrderWhereInput[] = [
      { email: { contains: text, mode: 'insensitive' } },
      { shipLastName: { contains: text, mode: 'insensitive' } },
      { shipFirstName: { contains: text, mode: 'insensitive' } },
      { phone: { contains: text.replace(/\s+/g, '') } },
      { trackingNumber: { equals: text, mode: 'insensitive' } },
      { publicId: text },
    ];
    // "1007" and "#1007" find the order by its number
    const digits = /^#?(\d{1,9})$/.exec(text);
    if (digits) or.push({ number: Number(digits[1]) });
    and.push({ OR: or });
  }
  return and.length ? { AND: and } : {};
}

const ORDER_BY: Record<OrderListFilters['sort'], Prisma.OrderOrderByWithRelationInput[]> = {
  newest: [{ placedAt: 'desc' }, { number: 'desc' }],
  oldest: [{ placedAt: 'asc' }, { number: 'asc' }],
  total_desc: [{ totalBani: 'desc' }, { number: 'desc' }],
  total_asc: [{ totalBani: 'asc' }, { number: 'desc' }],
};

export type OrderListRow = {
  id: string;
  number: number;
  status: OrderStatus;
  customerName: string;
  email: string;
  paymentMethod: 'CARD' | 'COD';
  paymentStatus: string;
  totalBani: number;
  itemCount: number;
  placedAt: Date;
  trackingNumber: string | null;
};

export async function listOrders(f: OrderListFilters) {
  const where = orderWhere(f);
  const page = Math.max(1, f.page);
  const [total, rows] = await Promise.all([
    prisma.order.count({ where }),
    prisma.order.findMany({
      where,
      orderBy: ORDER_BY[f.sort],
      skip: (page - 1) * ORDER_PAGE_SIZE,
      take: ORDER_PAGE_SIZE,
      include: { items: { select: { quantity: true } } },
    }),
  ]);
  const items: OrderListRow[] = rows.map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status as OrderStatus,
    customerName: `${o.shipFirstName} ${o.shipLastName}`,
    email: o.email,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    totalBani: o.totalBani,
    itemCount: o.items.reduce((n, i) => n + i.quantity, 0),
    placedAt: o.placedAt,
    trackingNumber: o.trackingNumber,
  }));
  return {
    items,
    total,
    page,
    pageSize: ORDER_PAGE_SIZE,
    pageCount: Math.max(1, Math.ceil(total / ORDER_PAGE_SIZE)),
  };
}

/** Number of orders per status (for the filter tabs) and how many card payments wait for a refund. */
export async function orderStatusCounts(): Promise<Record<string, number>> {
  const groups = await prisma.order.groupBy({ by: ['status'], _count: { _all: true } });
  return Object.fromEntries(groups.map((g) => [g.status, g._count._all]));
}

export async function exportOrdersCsv(f: OrderListFilters): Promise<string> {
  const rows = await prisma.order.findMany({
    where: orderWhere(f),
    orderBy: ORDER_BY[f.sort],
    take: EXPORT_LIMIT,
    include: { items: { select: { quantity: true } } },
  });
  const header = [
    'number',
    'placed_at',
    'status',
    'payment_method',
    'payment_status',
    'customer',
    'email',
    'phone',
    'city',
    'items',
    'subtotal',
    'discounts',
    'shipping',
    'cod_fee',
    'total',
    'refunded',
    'tracking_number',
  ];
  const money = (bani: number) => formatMoney(bani, 'ro').replace(/\s*lei$/, '');
  const body = rows.map((o) => [
    String(o.number),
    o.placedAt.toISOString(),
    o.status,
    o.paymentMethod,
    o.paymentStatus,
    `${o.shipFirstName} ${o.shipLastName}`,
    o.email,
    o.phone,
    o.shipCity,
    String(o.items.reduce((n, i) => n + i.quantity, 0)),
    money(o.subtotalBani),
    money(
      o.promotionDiscountBani + o.volumeDiscountBani + o.couponDiscountBani + o.pointsDiscountBani,
    ),
    money(o.shippingBani),
    money(o.codFeeBani),
    money(o.totalBani),
    money(o.refundedBani),
    o.trackingNumber ?? '',
  ]);
  return toCsv([header, ...body]);
}

// ───────────── Detail ─────────────

export async function getOrderDetail(id: string) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: { orderBy: { id: 'asc' } },
      events: { orderBy: { createdAt: 'asc' } },
      customer: { select: { id: true, email: true, anonymizedAt: true } },
    },
  });
  if (!order) return null;
  const state = toState(order);
  const actorIds = [...new Set(order.events.map((e) => e.actorId).filter((a): a is string => !!a))];
  const actors = new Map(
    (
      await prisma.adminUser.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, name: true },
      })
    ).map((a) => [a.id, a.name]),
  );
  return {
    actors,
    order,
    transitions: availableTransitions(state),
    refundable: refundableBani(state),
    refundTodo: needsRefundAfterCancel(state),
  };
}
export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

const toState = (o: {
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  trackingNumber: string | null;
  totalBani: number;
  refundedBani: number;
}): OrderStateInput => ({
  status: o.status as OrderStatus,
  paymentMethod: o.paymentMethod === 'CARD' ? 'CARD' : 'COD',
  paymentStatus: o.paymentStatus,
  trackingNumber: o.trackingNumber,
  totalBani: o.totalBani,
  refundedBani: o.refundedBani,
});

// ───────────── Changes ─────────────

export type OrderFailure =
  | { code: 'not_found' }
  | { code: 'conflict' }
  | { code: TransitionRefusal }
  | { code: 'tracking_invalid'; errors: TrackingErrors }
  | { code: 'not_shipped' }
  | { code: 'note_too_long' }
  | { code: 'refund_invalid'; reason: 'not_refundable' | 'invalid_amount' | 'exceeds' }
  | { code: 'provider_unavailable' }
  | { code: 'provider_error' }
  | { code: 'email_not_applicable' };
export type OrderResult = { ok: true; email?: SendResult } | ({ ok: false } & OrderFailure);

const TIMESTAMP: Partial<Record<OrderStatus, 'shippedAt' | 'deliveredAt' | 'cancelledAt'>> = {
  SHIPPED: 'shippedAt',
  DELIVERED: 'deliveredAt',
  CANCELLED: 'cancelledAt',
};

/**
 * Moves an order to a new status (`adminId` null: the system, e.g. a supplier status feedback). The rules live in the domain state machine; the update is
 * conditional on the status the operator saw, so two operators (or a payment webhook) cannot both
 * win. Writes the timeline and the audit log, then sends the customer e-mail for shipping/cancel.
 */
export async function changeOrderStatus(
  adminId: string | null,
  id: string,
  to: OrderStatus,
  tracking?: TrackingInput,
): Promise<OrderResult> {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return { ok: false, code: 'not_found' };
  const state = toState(order);

  let trackingData: ReturnType<typeof validateTracking>['data'] = null;
  if (to === 'SHIPPED') {
    // A number already on the order can be shipped as is; a typed one is validated and replaces it.
    if (tracking && (tracking.trackingNumber.trim() || !order.trackingNumber)) {
      const v = validateTracking(tracking);
      if (!v.data) return { ok: false, code: 'tracking_invalid', errors: v.errors };
      trackingData = v.data;
    }
  }
  const verdict = canTransition(state, to, { trackingNumber: trackingData?.trackingNumber });
  if (!verdict.ok) return { ok: false, code: verdict.reason };

  const now = new Date();
  const stamp = TIMESTAMP[to];
  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.order.updateMany({
      where: { id, status: order.status },
      data: {
        status: to,
        ...(stamp ? { [stamp]: now } : {}),
        ...(trackingData
          ? {
              trackingNumber: trackingData.trackingNumber,
              carrier: trackingData.carrier,
              trackingUrl: trackingData.trackingUrl,
            }
          : {}),
      },
    });
    if (res.count === 0) return false;
    // A cancelled order gives its coupon use back (it no longer counts against the limits).
    if (to === 'CANCELLED') {
      await tx.couponRedemption.deleteMany({ where: { orderId: id } });
      // ... and its loyalty points: what it earned is revoked, what it spent comes back.
      await reverseOrderPoints(tx, id, 'order_cancelled', now);
    }
    // A delivered order's points are released after the withdrawal period.
    if (to === 'DELIVERED') await onOrderDelivered(tx, id, now);
    await tx.orderEvent.create({
      data: {
        orderId: id,
        type: 'STATUS_CHANGE',
        fromStatus: order.status,
        toStatus: to,
        message: `${order.status} → ${to}`,
        data: trackingData ? { trackingNumber: trackingData.trackingNumber } : undefined,
        actorType: adminId ? 'admin' : 'system',
        actorId: adminId,
      },
    });
    return true;
  });
  if (!changed) return { ok: false, code: 'conflict' };

  await writeAudit({
    adminUserId: adminId,
    action: 'order.status',
    entityType: 'Order',
    entityId: id,
    before: { status: order.status },
    after: { status: to, ...(trackingData ? { trackingNumber: trackingData.trackingNumber } : {}) },
  });

  let email: SendResult | undefined;
  if (to === 'SHIPPED') email = await sendOrderEmail({ orderId: id }, 'order_shipped');
  if (to === 'CANCELLED') email = await sendOrderEmail({ orderId: id }, 'order_cancelled');
  return { ok: true, email };
}

/** Corrects the tracking details of an order that is already on its way and tells the customer. */
export async function updateTracking(
  adminId: string,
  id: string,
  input: TrackingInput,
): Promise<OrderResult> {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return { ok: false, code: 'not_found' };
  if (order.status !== 'SHIPPED') return { ok: false, code: 'not_shipped' };
  const v = validateTracking(input);
  if (!v.data) return { ok: false, code: 'tracking_invalid', errors: v.errors };
  const data = v.data;
  await prisma.$transaction([
    prisma.order.update({
      where: { id },
      data: {
        trackingNumber: data.trackingNumber,
        carrier: data.carrier,
        trackingUrl: data.trackingUrl,
      },
    }),
    prisma.orderEvent.create({
      data: {
        orderId: id,
        type: 'NOTE',
        message: 'tracking_updated',
        data: { trackingNumber: data.trackingNumber, previous: order.trackingNumber },
        actorType: 'admin',
        actorId: adminId,
      },
    }),
  ]);
  await writeAudit({
    adminUserId: adminId,
    action: 'order.tracking',
    entityType: 'Order',
    entityId: id,
    before: { trackingNumber: order.trackingNumber },
    after: { trackingNumber: data.trackingNumber },
  });
  const email = await sendOrderEmail({ orderId: id }, 'order_shipped', { force: true });
  return { ok: true, email };
}

export async function saveInternalNote(
  adminId: string,
  id: string,
  note: string,
): Promise<OrderResult> {
  const text = note.trim();
  if (text.length > MAX_NOTE) return { ok: false, code: 'note_too_long' };
  const order = await prisma.order.findUnique({ where: { id }, select: { internalNote: true } });
  if (!order) return { ok: false, code: 'not_found' };
  await prisma.order.update({ where: { id }, data: { internalNote: text || null } });
  await writeAudit({
    adminUserId: adminId,
    action: 'order.note',
    entityType: 'Order',
    entityId: id,
    before: { internalNote: order.internalNote },
    after: { internalNote: text || null },
  });
  return { ok: true };
}

/**
 * Returns money to the customer's card through the payment adapter (partial or full). The provider
 * call is idempotent per (order, already-refunded amount, amount), so a double click cannot refund
 * twice; the order is updated only if nothing else was refunded in between.
 */
export async function refundOrder(
  adminId: string,
  id: string,
  amountBani: number,
): Promise<OrderResult> {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return { ok: false, code: 'not_found' };
  const state = toState(order);
  const decision = decideRefund(state, amountBani);
  if (!decision.ok) return { ok: false, code: 'refund_invalid', reason: decision.reason };
  const provider = await getPaymentProvider();
  if (!provider || !order.stripePaymentIntentId) return { ok: false, code: 'provider_unavailable' };

  let refundId: string;
  try {
    refundId = (
      await provider.refund({
        intentId: order.stripePaymentIntentId,
        amountBani,
        idempotencyKey: `refund-${order.id}-${order.refundedBani}-${amountBani}`,
      })
    ).id;
  } catch (err) {
    console.error(
      `[refund] order ${order.number} failed:`,
      err instanceof Error ? err.message : 'unknown error',
    );
    await prisma.orderEvent.create({
      data: {
        orderId: id,
        type: 'INTEGRATION',
        message: 'refund_failed',
        data: { amountBani, error: err instanceof Error ? err.message.slice(0, 200) : 'unknown' },
        actorType: 'admin',
        actorId: adminId,
      },
    });
    return { ok: false, code: 'provider_error' };
  }

  const changed = await prisma.$transaction(async (tx) => {
    const res = await tx.order.updateMany({
      where: { id, refundedBani: order.refundedBani },
      data: {
        refundedBani: decision.refundedBani,
        paymentStatus: decision.paymentStatus,
        status: decision.status,
      },
    });
    if (res.count === 0) return false;
    await tx.orderEvent.create({
      data: {
        orderId: id,
        type: 'PAYMENT',
        message: decision.paymentStatus === 'REFUNDED' ? 'refunded' : 'partially_refunded',
        data: { amountBani, refundedBani: decision.refundedBani, refundId },
        actorType: 'admin',
        actorId: adminId,
      },
    });
    if (decision.status !== order.status) {
      await tx.orderEvent.create({
        data: {
          orderId: id,
          type: 'STATUS_CHANGE',
          fromStatus: order.status,
          toStatus: decision.status,
          message: `${order.status} → ${decision.status}`,
          actorType: 'admin',
          actorId: adminId,
        },
      });
    }
    return true;
  });
  if (!changed) return { ok: false, code: 'conflict' };
  await writeAudit({
    adminUserId: adminId,
    action: 'order.refund',
    entityType: 'Order',
    entityId: id,
    before: { refundedBani: order.refundedBani, paymentStatus: order.paymentStatus },
    after: { refundedBani: decision.refundedBani, paymentStatus: decision.paymentStatus, refundId },
  });
  return { ok: true };
}

/** Sends a customer e-mail again (e.g. it bounced or went to spam). Only mails that make sense now. */
export async function resendOrderEmail(
  adminId: string,
  id: string,
  kind: OrderEmailKind,
): Promise<OrderResult> {
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return { ok: false, code: 'not_found' };
  const applicable =
    kind === 'order_confirmation'
      ? order.status !== 'AWAITING_PAYMENT' && order.status !== 'NEW'
      : kind === 'order_shipped'
        ? !!order.trackingNumber && ['SHIPPED', 'DELIVERED', 'CLOSED'].includes(order.status)
        : order.status === 'CANCELLED';
  if (!applicable) return { ok: false, code: 'email_not_applicable' };
  const email = await sendOrderEmail({ orderId: id }, kind, { force: true });
  await writeAudit({
    adminUserId: adminId,
    action: 'order.email_resend',
    entityType: 'Order',
    entityId: id,
    after: { kind, result: email },
  });
  return { ok: true, email };
}
