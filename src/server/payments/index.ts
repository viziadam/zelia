import { sha256Hex } from '@/server/crypto';
import { SETTING_KEYS as K, getSecret } from '@/server/store-settings';
import { createMockProvider } from './mock-provider';
import type { PaymentProvider } from './provider';
import { createRealStripeClient, createStripeProvider } from './stripe-provider';

let cached: { key: string; provider: PaymentProvider } | undefined;

/**
 * Stripe when a secret key is set (admin settings first, then STRIPE_SECRET_KEY); the offline mock
 * outside production; otherwise none, and the checkout offers cash on delivery only.
 */
export async function getPaymentProvider(): Promise<PaymentProvider | null> {
  const secretKey = (await getSecret(K.stripeSecretKey)) || process.env.STRIPE_SECRET_KEY || '';
  const webhookSecret =
    (await getSecret(K.stripeWebhookSecret)) || process.env.STRIPE_WEBHOOK_SECRET || '';
  const key = sha256Hex(secretKey ? `stripe|${secretKey}|${webhookSecret}` : 'mock');
  if (cached?.key === key) return cached.provider;
  let provider: PaymentProvider | null = null;
  if (secretKey) {
    provider = createStripeProvider(createRealStripeClient(secretKey), webhookSecret);
  } else if (process.env.NODE_ENV !== 'production') {
    provider = createMockProvider();
  }
  if (!provider) return null;
  cached = { key, provider };
  return provider;
}

export const isCardPaymentEnabled = async (): Promise<boolean> =>
  (await getPaymentProvider()) !== null;
