/** Card-payment adapter (SPEC 6/S1.7). The shop talks to this interface, never to Stripe directly. */

export type IntentStatus =
  'requires_payment_method' | 'requires_action' | 'processing' | 'succeeded' | 'canceled';

export type CreateIntentArgs = {
  orderId: string;
  publicId: string;
  orderNumber: number;
  /** Integer bani (RON). */
  amountBani: number;
};

export type PaymentWebhookEvent = {
  /** Provider event id, for logs. */
  id: string;
  type: 'payment_succeeded' | 'payment_failed' | 'ignored';
  intentId: string | null;
  /** Our order id, from the intent metadata. */
  orderId: string | null;
};

export type RefundArgs = {
  intentId: string;
  /** Integer bani (RON), at most what is still refundable. */
  amountBani: number;
  /** Same key → same refund, so a repeated click or retry never returns the money twice. */
  idempotencyKey: string;
};

export interface PaymentProvider {
  readonly kind: 'stripe' | 'mock';
  createIntent(args: CreateIntentArgs): Promise<{ id: string; clientSecret: string }>;
  retrieveIntent(
    id: string,
  ): Promise<{ id: string; status: IntentStatus; clientSecret: string | null }>;
  refund(args: RefundArgs): Promise<{ id: string }>;
  /** Verifies the signature and parses the event; throws when the signature is invalid. */
  verifyWebhook(rawBody: string, signature: string | null): PaymentWebhookEvent;
}
