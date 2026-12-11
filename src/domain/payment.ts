/**
 * Order state changes caused by a card-payment result (SPEC 4.6, S1.7). Pure; the database layer
 * applies the decision. Webhooks can arrive twice or out of order, so every rule is idempotent.
 */

export type PaymentResult = 'succeeded' | 'failed';

export type OrderPaymentState = {
  status: string;
  paymentStatus: string;
  paymentMethod: 'CARD' | 'COD';
};

export type PaymentDecision = {
  status: string;
  paymentStatus: 'PAID' | 'FAILED';
  /** Short machine key for the order timeline. */
  note: 'payment_succeeded' | 'payment_failed' | 'paid_after_cancellation';
};

/** The new state, or null when the event changes nothing. */
export function decidePaymentUpdate(
  current: OrderPaymentState,
  result: PaymentResult,
): PaymentDecision | null {
  if (current.paymentMethod !== 'CARD') return null;
  if (current.paymentStatus === 'PAID' || current.paymentStatus === 'REFUNDED') return null;

  if (result === 'succeeded') {
    if (current.status === 'CANCELLED')
      return { status: 'CANCELLED', paymentStatus: 'PAID', note: 'paid_after_cancellation' };
    return {
      status: current.status === 'AWAITING_PAYMENT' ? 'CONFIRMED' : current.status,
      paymentStatus: 'PAID',
      note: 'payment_succeeded',
    };
  }
  if (current.paymentStatus === 'FAILED') return null;
  return { status: current.status, paymentStatus: 'FAILED', note: 'payment_failed' };
}
