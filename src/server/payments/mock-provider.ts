import Stripe from 'stripe';
import { createStripeProvider, type StripeLike } from './stripe-provider';

/** Signing secret of the development mock; the real one comes from STRIPE_WEBHOOK_SECRET. */
export const MOCK_WEBHOOK_SECRET = 'whsec_mock_development_only';

/**
 * Offline stand-in for Stripe (development and e2e only; never selected in production). It creates
 * deterministic intents without a network call, and verifies webhooks with the same Stripe code and
 * a fixed secret, so the signature path is exercised for real.
 */
export function createMockProvider() {
  const verifier = new Stripe('sk_test_mock');
  const client: StripeLike = {
    paymentIntents: {
      async create(params) {
        const orderId = String((params.metadata as Record<string, string>).orderId);
        const id = `pi_mock_${orderId}`;
        return { id, client_secret: `${id}_secret_mock` };
      },
      async retrieve(id) {
        return { id, status: 'requires_payment_method', client_secret: `${id}_secret_mock` };
      },
    },
    refunds: {
      async create(params, options) {
        // Deterministic per idempotency key, like Stripe's replay behaviour.
        return { id: `re_mock_${options?.idempotencyKey ?? params.payment_intent}` };
      },
    },
    webhooks: verifier.webhooks,
  };
  return createStripeProvider(client, MOCK_WEBHOOK_SECRET, 'mock');
}

/** Test cards of the mock form, mirroring Stripe's well-known numbers. */
export const MOCK_CARD_OK = '4242424242424242';
export const MOCK_CARD_DECLINED = '4000000000000002';

/** Builds a signed webhook delivery (what Stripe would send); used by the mock payment and tests. */
export function signMockWebhook(
  type: 'payment_intent.succeeded' | 'payment_intent.payment_failed',
  intentId: string,
  orderId: string,
): { payload: string; signature: string } {
  const payload = JSON.stringify({
    id: `evt_mock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    object: 'event',
    type,
    data: { object: { id: intentId, object: 'payment_intent', metadata: { orderId } } },
  });
  const signature = new Stripe('sk_test_mock').webhooks.generateTestHeaderString({
    payload,
    secret: MOCK_WEBHOOK_SECRET,
  });
  return { payload, signature };
}
