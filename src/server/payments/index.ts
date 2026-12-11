import { createMockProvider } from './mock-provider';
import type { PaymentProvider } from './provider';
import { createRealStripeClient, createStripeProvider } from './stripe-provider';

let cached: PaymentProvider | null | undefined;

/**
 * Stripe when STRIPE_SECRET_KEY is set; the offline mock outside production; otherwise none, and the
 * checkout offers cash on delivery only. Keys come from the environment (admin settings: S1.14).
 */
export function getPaymentProvider(): PaymentProvider | null {
  if (cached !== undefined) return cached;
  const key = process.env.STRIPE_SECRET_KEY;
  if (key) {
    cached = createStripeProvider(
      createRealStripeClient(key),
      process.env.STRIPE_WEBHOOK_SECRET ?? '',
    );
  } else if (process.env.NODE_ENV !== 'production') {
    cached = createMockProvider();
  } else {
    cached = null;
  }
  return cached;
}

export const isCardPaymentEnabled = (): boolean => getPaymentProvider() !== null;
