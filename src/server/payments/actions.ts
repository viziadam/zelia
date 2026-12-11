'use server';

import { isLocale } from '@/i18n/routing';
import { RateLimiter } from '@/server/rate-limit';
import { payWithMock, preparePayment, type PreparedPayment } from './orders';

const limiter = new RateLimiter(20, 10 * 60_000);
const valid = (id: unknown): id is string =>
  typeof id === 'string' && /^[A-Za-z0-9_-]{10,40}$/.test(id);

export async function preparePaymentAction(
  locale: string,
  publicId: string,
): Promise<PreparedPayment> {
  if (!isLocale(locale) || !valid(publicId) || !limiter.allow(`prep|${publicId}`))
    return { state: 'unavailable' };
  return preparePayment(publicId);
}

export async function mockPayAction(publicId: string, cardNumber: string) {
  if (!valid(publicId) || typeof cardNumber !== 'string' || !limiter.allow(`mock|${publicId}`))
    return 'unavailable' as const;
  return payWithMock(publicId, cardNumber.slice(0, 30));
}
