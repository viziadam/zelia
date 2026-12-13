import { describe, expect, it } from 'vitest';
import {
  ORDER_STATUSES,
  availableTransitions,
  canTransition,
  decideRefund,
  needsRefundAfterCancel,
  refundableBani,
  type OrderStateInput,
  type OrderStatus,
} from './order-state';

const order = (over: Partial<OrderStateInput> = {}): OrderStateInput => ({
  status: 'CONFIRMED',
  paymentMethod: 'COD',
  paymentStatus: 'COD',
  trackingNumber: null,
  totalBani: 20_000,
  refundedBani: 0,
  ...over,
});
const card = (over: Partial<OrderStateInput> = {}) =>
  order({ paymentMethod: 'CARD', paymentStatus: 'PAID', ...over });

/** Every allowed edge of the SPEC 5.5 flow for a cash-on-delivery order. */
const ALLOWED: Record<OrderStatus, OrderStatus[]> = {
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

describe('order state machine – transition table', () => {
  it('knows all eleven statuses', () => {
    expect(ORDER_STATUSES).toHaveLength(11);
  });

  for (const from of ORDER_STATUSES) {
    for (const to of ORDER_STATUSES) {
      const allowed = ALLOWED[from].includes(to);
      it(`${from} → ${to} is ${allowed ? 'allowed' : 'impossible'}`, () => {
        // COD order with a tracking number so that only the table decides
        const o = order({ status: from, trackingNumber: 'AWB1' });
        const verdict = canTransition(o, to, { trackingNumber: 'AWB1' });
        if (allowed) {
          // cash-on-delivery has no payment guard; NEW → AWAITING_PAYMENT is a card-only step
          if (from === 'NEW' && to === 'AWAITING_PAYMENT') expect(verdict.ok).toBe(false);
          else expect(verdict).toEqual({ ok: true });
        } else {
          expect(verdict).toEqual({ ok: false, reason: 'not_allowed' });
        }
      });
    }
  }
});

describe('order state machine – guards', () => {
  it('a card order that has not been paid cannot be confirmed by hand', () => {
    const o = card({ status: 'AWAITING_PAYMENT', paymentStatus: 'PENDING' });
    expect(canTransition(o, 'CONFIRMED')).toEqual({ ok: false, reason: 'payment_required' });
    expect(canTransition({ ...o, paymentStatus: 'FAILED' }, 'CONFIRMED').ok).toBe(false);
    expect(canTransition({ ...o, paymentStatus: 'PAID' }, 'CONFIRMED')).toEqual({ ok: true });
  });
  it('NEW → AWAITING_PAYMENT only exists for card orders', () => {
    expect(
      canTransition(card({ status: 'NEW', paymentStatus: 'PENDING' }), 'AWAITING_PAYMENT'),
    ).toEqual({ ok: true });
    expect(canTransition(order({ status: 'NEW' }), 'AWAITING_PAYMENT').ok).toBe(false);
  });
  it('shipping needs a tracking number, from the order or from the form', () => {
    const o = order({ status: 'SUPPLIER_CONFIRMED' });
    expect(canTransition(o, 'SHIPPED')).toEqual({ ok: false, reason: 'tracking_required' });
    expect(canTransition(o, 'SHIPPED', { trackingNumber: '   ' }).ok).toBe(false);
    expect(canTransition(o, 'SHIPPED', { trackingNumber: 'AWB123' })).toEqual({ ok: true });
    expect(canTransition({ ...o, trackingNumber: 'AWB9' }, 'SHIPPED')).toEqual({ ok: true });
  });
  it('a card order that is still unpaid cannot be shipped', () => {
    const o = card({ status: 'CONFIRMED', paymentStatus: 'PENDING', trackingNumber: 'A' });
    expect(canTransition(o, 'SHIPPED')).toEqual({ ok: false, reason: 'payment_required' });
  });
  it('REFUNDED needs the money to have been returned (card) – cash orders are settled by hand', () => {
    const base = { status: 'RETURN_IN_PROGRESS' } as const;
    expect(canTransition(card(base), 'REFUNDED')).toEqual({ ok: false, reason: 'refund_required' });
    expect(
      canTransition(card({ ...base, paymentStatus: 'PARTIALLY_REFUNDED' }), 'REFUNDED').ok,
    ).toBe(false);
    expect(canTransition(card({ ...base, paymentStatus: 'REFUNDED' }), 'REFUNDED')).toEqual({
      ok: true,
    });
    expect(canTransition(order(base), 'REFUNDED')).toEqual({ ok: true });
  });
  it('a shipped, delivered, closed or cancelled order cannot be cancelled', () => {
    for (const status of ['SHIPPED', 'DELIVERED', 'CLOSED', 'CANCELLED', 'REFUNDED'] as const) {
      expect(canTransition(order({ status, trackingNumber: 'A' }), 'CANCELLED')).toEqual({
        ok: false,
        reason: 'not_allowed',
      });
    }
  });
  it('the same status is never a transition', () => {
    expect(canTransition(order(), 'CONFIRMED')).toEqual({ ok: false, reason: 'not_allowed' });
  });
});

describe('availableTransitions', () => {
  it('offers the shipping step before the tracking number is known (the form asks for it)', () => {
    expect(availableTransitions(order({ status: 'CONFIRMED' }))).toEqual([
      'FORWARDED',
      'SHIPPED',
      'CANCELLED',
    ]);
  });
  it('offers nothing from terminal states', () => {
    for (const status of ['CLOSED', 'CANCELLED', 'REFUNDED'] as const)
      expect(availableTransitions(order({ status }))).toEqual([]);
  });
  it('hides steps a card order cannot take yet', () => {
    const o = card({ status: 'AWAITING_PAYMENT', paymentStatus: 'PENDING' });
    expect(availableTransitions(o)).toEqual(['CANCELLED']);
  });
});

describe('refunds', () => {
  it('only paid card orders are refundable, up to what is left', () => {
    expect(refundableBani(card())).toBe(20_000);
    expect(refundableBani(card({ paymentStatus: 'PARTIALLY_REFUNDED', refundedBani: 5_000 }))).toBe(
      15_000,
    );
    expect(refundableBani(card({ paymentStatus: 'REFUNDED', refundedBani: 20_000 }))).toBe(0);
    expect(refundableBani(card({ paymentStatus: 'PENDING' }))).toBe(0);
    expect(refundableBani(order())).toBe(0);
  });
  it('a partial refund keeps the order status', () => {
    expect(decideRefund(card({ status: 'DELIVERED' }), 5_000)).toEqual({
      ok: true,
      refundedBani: 5_000,
      paymentStatus: 'PARTIALLY_REFUNDED',
      status: 'DELIVERED',
    });
  });
  it('refunding the rest completes it; a return in progress becomes REFUNDED', () => {
    const partly = card({
      status: 'RETURN_IN_PROGRESS',
      paymentStatus: 'PARTIALLY_REFUNDED',
      refundedBani: 5_000,
    });
    expect(decideRefund(partly, 15_000)).toEqual({
      ok: true,
      refundedBani: 20_000,
      paymentStatus: 'REFUNDED',
      status: 'REFUNDED',
    });
    // a cancelled order stays cancelled
    expect(decideRefund(card({ status: 'CANCELLED' }), 20_000)).toMatchObject({
      ok: true,
      paymentStatus: 'REFUNDED',
      status: 'CANCELLED',
    });
  });
  it('rejects zero, fractional, negative and too large amounts', () => {
    for (const amount of [0, -1, 1.5, Number.NaN]) {
      expect(decideRefund(card(), amount)).toEqual({ ok: false, reason: 'invalid_amount' });
    }
    expect(decideRefund(card(), 20_001)).toEqual({ ok: false, reason: 'exceeds' });
    expect(decideRefund(order(), 100)).toEqual({ ok: false, reason: 'not_refundable' });
    expect(decideRefund(card({ paymentStatus: 'REFUNDED', refundedBani: 20_000 }), 1)).toEqual({
      ok: false,
      reason: 'not_refundable',
    });
  });
  it('cancelling a paid card order leaves a refund to do', () => {
    expect(needsRefundAfterCancel(card({ status: 'CANCELLED' }))).toBe(true);
    expect(
      needsRefundAfterCancel(
        card({ status: 'CANCELLED', paymentStatus: 'REFUNDED', refundedBani: 20_000 }),
      ),
    ).toBe(false);
    expect(needsRefundAfterCancel(order({ status: 'CANCELLED' }))).toBe(false);
    expect(needsRefundAfterCancel(card({ status: 'CONFIRMED' }))).toBe(false);
  });
});
