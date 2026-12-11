import { describe, expect, it } from 'vitest';
import { decidePaymentUpdate, type OrderPaymentState } from './payment';

const state = (over: Partial<OrderPaymentState> = {}): OrderPaymentState => ({
  status: 'AWAITING_PAYMENT',
  paymentStatus: 'PENDING',
  paymentMethod: 'CARD',
  ...over,
});

describe('decidePaymentUpdate – payment succeeded', () => {
  it('confirms an order that was waiting for payment', () => {
    expect(decidePaymentUpdate(state(), 'succeeded')).toEqual({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
      note: 'payment_succeeded',
    });
  });
  it('also recovers from an earlier failed attempt', () => {
    expect(decidePaymentUpdate(state({ paymentStatus: 'FAILED' }), 'succeeded')).toMatchObject({
      status: 'CONFIRMED',
      paymentStatus: 'PAID',
    });
  });
  it('is idempotent: a repeated event changes nothing', () => {
    expect(
      decidePaymentUpdate(state({ status: 'CONFIRMED', paymentStatus: 'PAID' }), 'succeeded'),
    ).toBeNull();
  });
  it('records money for an order cancelled meanwhile without reviving it', () => {
    expect(decidePaymentUpdate(state({ status: 'CANCELLED' }), 'succeeded')).toEqual({
      status: 'CANCELLED',
      paymentStatus: 'PAID',
      note: 'paid_after_cancellation',
    });
  });
  it('never touches cash-on-delivery orders', () => {
    expect(
      decidePaymentUpdate(
        state({ status: 'CONFIRMED', paymentStatus: 'COD', paymentMethod: 'COD' }),
        'succeeded',
      ),
    ).toBeNull();
  });
});

describe('decidePaymentUpdate – payment failed', () => {
  it('marks the payment failed but keeps the order open for a retry', () => {
    expect(decidePaymentUpdate(state(), 'failed')).toEqual({
      status: 'AWAITING_PAYMENT',
      paymentStatus: 'FAILED',
      note: 'payment_failed',
    });
  });
  it('ignores a late failure after the order was paid', () => {
    expect(
      decidePaymentUpdate(state({ status: 'CONFIRMED', paymentStatus: 'PAID' }), 'failed'),
    ).toBeNull();
  });
  it('is idempotent for a repeated failure', () => {
    expect(decidePaymentUpdate(state({ paymentStatus: 'FAILED' }), 'failed')).toBeNull();
  });
});
