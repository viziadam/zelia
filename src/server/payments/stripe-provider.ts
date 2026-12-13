import Stripe from 'stripe';
import type { IntentStatus, PaymentProvider, PaymentWebhookEvent } from './provider';

/** The few Stripe calls we use; narrow so tests can pass a fake client. */
export type StripeLike = {
  paymentIntents: {
    create(
      params: Record<string, unknown>,
      options?: { idempotencyKey?: string },
    ): Promise<{ id: string; client_secret: string | null }>;
    retrieve(id: string): Promise<{ id: string; status: string; client_secret: string | null }>;
  };
  refunds: {
    create(
      params: { payment_intent: string; amount: number; metadata?: Record<string, string> },
      options?: { idempotencyKey?: string },
    ): Promise<{ id: string }>;
  };
  webhooks: {
    constructEvent(payload: string, header: string, secret: string): Stripe.Event;
  };
};

const KNOWN: IntentStatus[] = [
  'requires_payment_method',
  'requires_action',
  'processing',
  'succeeded',
  'canceled',
];
const asStatus = (s: string): IntentStatus =>
  (KNOWN as string[]).includes(s) ? (s as IntentStatus) : 'requires_payment_method';

export function parseStripeEvent(event: Stripe.Event): PaymentWebhookEvent {
  if (event.type === 'payment_intent.succeeded' || event.type === 'payment_intent.payment_failed') {
    const intent = event.data.object as Stripe.PaymentIntent;
    return {
      id: event.id,
      type: event.type === 'payment_intent.succeeded' ? 'payment_succeeded' : 'payment_failed',
      intentId: intent.id,
      orderId: intent.metadata?.orderId ?? null,
    };
  }
  return { id: event.id, type: 'ignored', intentId: null, orderId: null };
}

export function createStripeProvider(
  client: StripeLike,
  webhookSecret: string,
  kind: 'stripe' | 'mock' = 'stripe',
): PaymentProvider {
  return {
    kind,
    async createIntent(a) {
      if (!Number.isInteger(a.amountBani) || a.amountBani <= 0)
        throw new Error(`Invalid payment amount: ${a.amountBani}`);
      const intent = await client.paymentIntents.create(
        {
          amount: a.amountBani, // RON is a two-decimal currency: Stripe expects bani
          currency: 'ron',
          automatic_payment_methods: { enabled: true },
          description: `Order ${a.orderNumber}`,
          metadata: {
            orderId: a.orderId,
            publicId: a.publicId,
            orderNumber: String(a.orderNumber),
          },
        },
        // One intent per order, even if two requests race.
        { idempotencyKey: `order-${a.orderId}` },
      );
      if (!intent.client_secret) throw new Error('Stripe returned no client secret');
      return { id: intent.id, clientSecret: intent.client_secret };
    },
    async retrieveIntent(id) {
      const i = await client.paymentIntents.retrieve(id);
      return { id: i.id, status: asStatus(i.status), clientSecret: i.client_secret };
    },
    async refund(a) {
      if (!Number.isInteger(a.amountBani) || a.amountBani <= 0)
        throw new Error(`Invalid refund amount: ${a.amountBani}`);
      const refund = await client.refunds.create(
        { payment_intent: a.intentId, amount: a.amountBani },
        { idempotencyKey: a.idempotencyKey },
      );
      return { id: refund.id };
    },
    verifyWebhook(rawBody, signature) {
      if (!signature) throw new Error('Missing Stripe-Signature header');
      return parseStripeEvent(client.webhooks.constructEvent(rawBody, signature, webhookSecret));
    },
  };
}

export function createRealStripeClient(secretKey: string): StripeLike {
  return new Stripe(secretKey, { timeout: 10_000, maxNetworkRetries: 1 }) as unknown as StripeLike;
}
