/**
 * Order state machine (SPEC 5.5, S1.13). Pure rules: which status an order may move to, what each
 * move requires, and how refunds change the payment state. The database layer enforces the same
 * rules, so a forbidden transition cannot be written whatever the UI sends.
 */

export const ORDER_STATUSES = [
  'NEW',
  'AWAITING_PAYMENT',
  'CONFIRMED',
  'FORWARDED',
  'SUPPLIER_CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CLOSED',
  'CANCELLED',
  'RETURN_IN_PROGRESS',
  'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const isOrderStatus = (v: unknown): v is OrderStatus =>
  typeof v === 'string' && (ORDER_STATUSES as readonly string[]).includes(v);

export type OrderStateInput = {
  status: OrderStatus;
  paymentMethod: 'CARD' | 'COD';
  /** PENDING | PAID | FAILED | PARTIALLY_REFUNDED | REFUNDED | COD */
  paymentStatus: string;
  trackingNumber?: string | null;
  totalBani: number;
  refundedBani: number;
};

/** Edges of the flow. Shipping may skip the supplier steps (the operator ships it by hand). */
const FLOW: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW: ['AWAITING_PAYMENT', 'CONFIRMED', 'CANCELLED'],
  AWAITING_PAYMENT: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['FORWARDED', 'SHIPPED', 'CANCELLED'],
  FORWARDED: ['SUPPLIER_CONFIRMED', 'SHIPPED', 'CANCELLED'],
  SUPPLIER_CONFIRMED: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED', 'RETURN_IN_PROGRESS'],
  DELIVERED: ['CLOSED', 'RETURN_IN_PROGRESS'],
  CLOSED: [],
  CANCELLED: [],
  RETURN_IN_PROGRESS: ['DELIVERED', 'REFUNDED'],
  REFUNDED: [],
};

export type TransitionRefusal =
  'not_allowed' | 'payment_required' | 'tracking_required' | 'refund_required';
export type TransitionVerdict = { ok: true } | { ok: false; reason: TransitionRefusal };

const isPaid = (o: OrderStateInput) =>
  o.paymentMethod === 'COD' ||
  o.paymentStatus === 'PAID' ||
  o.paymentStatus === 'PARTIALLY_REFUNDED';

/** Whether `order` may move to `to`; `input.trackingNumber` is the number typed in the same step. */
export function canTransition(
  order: OrderStateInput,
  to: OrderStatus,
  input: { trackingNumber?: string | null } = {},
): TransitionVerdict {
  if (!FLOW[order.status].includes(to)) return { ok: false, reason: 'not_allowed' };
  // Awaiting payment is a card-only state.
  if (to === 'AWAITING_PAYMENT' && order.paymentMethod !== 'CARD')
    return { ok: false, reason: 'not_allowed' };
  // No fulfilment of money that has not arrived.
  if ((to === 'CONFIRMED' || to === 'SHIPPED') && !isPaid(order))
    return { ok: false, reason: 'payment_required' };
  if (to === 'SHIPPED') {
    const tracking = (input.trackingNumber ?? order.trackingNumber ?? '').trim();
    if (!tracking) return { ok: false, reason: 'tracking_required' };
  }
  if (to === 'REFUNDED' && order.paymentMethod === 'CARD' && order.paymentStatus !== 'REFUNDED')
    return { ok: false, reason: 'refund_required' };
  return { ok: true };
}

/** Targets to offer in the UI: everything but the tracking number is checked (the form asks for it). */
export function availableTransitions(order: OrderStateInput): OrderStatus[] {
  return FLOW[order.status].filter((to) => {
    const v = canTransition(order, to, { trackingNumber: 'pending-input' });
    return v.ok;
  });
}

/** Money that can still be returned through the payment provider. */
export function refundableBani(o: OrderStateInput): number {
  if (o.paymentMethod !== 'CARD') return 0;
  if (o.paymentStatus !== 'PAID' && o.paymentStatus !== 'PARTIALLY_REFUNDED') return 0;
  return Math.max(0, o.totalBani - o.refundedBani);
}

export type RefundDecision =
  | {
      ok: true;
      refundedBani: number;
      paymentStatus: 'PARTIALLY_REFUNDED' | 'REFUNDED';
      status: OrderStatus;
    }
  | { ok: false; reason: 'not_refundable' | 'invalid_amount' | 'exceeds' };

export function decideRefund(o: OrderStateInput, amountBani: number): RefundDecision {
  const left = refundableBani(o);
  if (left <= 0) return { ok: false, reason: 'not_refundable' };
  if (!Number.isInteger(amountBani) || amountBani <= 0)
    return { ok: false, reason: 'invalid_amount' };
  if (amountBani > left) return { ok: false, reason: 'exceeds' };
  const refundedBani = o.refundedBani + amountBani;
  const full = refundedBani >= o.totalBani;
  return {
    ok: true,
    refundedBani,
    paymentStatus: full ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
    status: full && o.status === 'RETURN_IN_PROGRESS' ? 'REFUNDED' : o.status,
  };
}

/** A cancelled order whose card payment still has to be returned (shown as a to-do). */
export const needsRefundAfterCancel = (o: OrderStateInput): boolean =>
  o.status === 'CANCELLED' && refundableBani(o) > 0;
