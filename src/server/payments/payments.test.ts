import Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';
import { createMockProvider, signMockWebhook } from './mock-provider';
import { createStripeProvider, type StripeLike } from './stripe-provider';

const SECRET = 'whsec_unit_test';
const stripe = new Stripe('sk_test_unit');

const fake = () => {
  const create = vi.fn(async () => ({ id: 'pi_1', client_secret: 'pi_1_secret_x' }));
  const client: StripeLike = {
    paymentIntents: {
      create,
      retrieve: vi.fn(async (id: string) => ({ id, status: 'succeeded', client_secret: 's' })),
    },
    webhooks: stripe.webhooks,
  };
  return { client, create };
};

const event = (type: string, intent: Record<string, unknown>) =>
  JSON.stringify({
    id: 'evt_1',
    object: 'event',
    type,
    data: { object: { object: 'payment_intent', ...intent } },
  });
const signed = (payload: string, secret = SECRET) =>
  stripe.webhooks.generateTestHeaderString({ payload, secret });

describe('Stripe provider – intents', () => {
  it('creates one RON intent per order with the amount in integer bani', async () => {
    const { client, create } = fake();
    const p = createStripeProvider(client, SECRET);
    const r = await p.createIntent({
      orderId: 'ord_1',
      publicId: 'pub',
      orderNumber: 1007,
      amountBani: 12_998,
    });
    expect(r).toEqual({ id: 'pi_1', clientSecret: 'pi_1_secret_x' });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12_998,
        currency: 'ron',
        automatic_payment_methods: { enabled: true },
        metadata: { orderId: 'ord_1', publicId: 'pub', orderNumber: '1007' },
      }),
      { idempotencyKey: 'order-ord_1' },
    );
  });
  it('refuses non-integer or non-positive amounts', async () => {
    const p = createStripeProvider(fake().client, SECRET);
    for (const amountBani of [0, -5, 10.5, Number.NaN])
      await expect(
        p.createIntent({ orderId: 'o', publicId: 'p', orderNumber: 1, amountBani }),
      ).rejects.toThrow();
  });
  it('maps unknown statuses to "requires_payment_method"', async () => {
    const { client } = fake();
    client.paymentIntents.retrieve = async (id) => ({ id, status: 'weird', client_secret: null });
    expect((await createStripeProvider(client, SECRET).retrieveIntent('pi_9')).status).toBe(
      'requires_payment_method',
    );
  });
});

describe('Stripe provider – webhook signature', () => {
  const p = createStripeProvider(fake().client, SECRET);
  const ok = event('payment_intent.succeeded', { id: 'pi_1', metadata: { orderId: 'ord_1' } });

  it('accepts a correctly signed event and parses it', () => {
    expect(p.verifyWebhook(ok, signed(ok))).toEqual({
      id: 'evt_1',
      type: 'payment_succeeded',
      intentId: 'pi_1',
      orderId: 'ord_1',
    });
    const failed = event('payment_intent.payment_failed', { id: 'pi_2', metadata: {} });
    expect(p.verifyWebhook(failed, signed(failed))).toMatchObject({
      type: 'payment_failed',
      intentId: 'pi_2',
      orderId: null,
    });
  });
  it('ignores event types it does not handle', () => {
    const other = event('charge.refunded', { id: 'ch_1' });
    expect(p.verifyWebhook(other, signed(other)).type).toBe('ignored');
  });
  it('rejects a wrong secret, a tampered body and a missing header', () => {
    expect(() => p.verifyWebhook(ok, signed(ok, 'whsec_other'))).toThrow();
    expect(() => p.verifyWebhook(ok.replace('ord_1', 'ord_2'), signed(ok))).toThrow();
    expect(() => p.verifyWebhook(ok, null)).toThrow();
    expect(() => p.verifyWebhook(ok, 'garbage')).toThrow();
  });
});

describe('mock provider', () => {
  const p = createMockProvider();
  it('creates deterministic intents without network', async () => {
    const a = await p.createIntent({
      orderId: 'ord_7',
      publicId: 'x',
      orderNumber: 7,
      amountBani: 100,
    });
    expect(a).toEqual({ id: 'pi_mock_ord_7', clientSecret: 'pi_mock_ord_7_secret_mock' });
    expect(p.kind).toBe('mock');
  });
  it('verifies its own signed webhooks and rejects foreign ones', () => {
    const { payload, signature } = signMockWebhook(
      'payment_intent.succeeded',
      'pi_mock_ord_7',
      'ord_7',
    );
    expect(p.verifyWebhook(payload, signature)).toMatchObject({
      type: 'payment_succeeded',
      orderId: 'ord_7',
    });
    expect(() => p.verifyWebhook(payload, signed(payload))).toThrow();
  });
});
