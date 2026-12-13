'use server';

import { cookies } from 'next/headers';
import { isLocale } from '@/i18n/routing';
import { CART_COUNT_COOKIE } from '@/lib/cart-count';
import { attachCartToCustomer } from '@/server/account/customer';
import { getCurrentCustomer } from '@/server/customer-auth';
import { RateLimiter } from '@/server/rate-limit';
import {
  addToCart,
  CART_COOKIE,
  CART_MAX_AGE_SECONDS,
  isCartToken,
  newCartToken,
  setQuantity,
  type AddResult,
} from './cart';

// Per cookie token (or "anon" before the first add): generous for people, a brake for scripts.
const limiter = new RateLimiter(60, 60_000);

async function writeCookies(token: string, count: number) {
  const jar = await cookies();
  const base = {
    path: '/',
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    maxAge: CART_MAX_AGE_SECONDS,
  };
  jar.set(CART_COOKIE, token, { ...base, httpOnly: true });
  jar.set(CART_COUNT_COOKIE, String(count), { ...base, httpOnly: false });
}

export async function addToCartAction(
  locale: string,
  productId: string,
  quantity: number,
): Promise<AddResult | { status: 'rate_limited'; count: number }> {
  if (!isLocale(locale) || typeof productId !== 'string') return { status: 'invalid', count: 0 };
  const jar = await cookies();
  const existing = jar.get(CART_COOKIE)?.value;
  const token = isCartToken(existing) ? existing : newCartToken();
  if (!limiter.allow(token)) return { status: 'rate_limited', count: 0 };
  const result = await addToCart(token, locale, productId, Number(quantity));
  if (result.status !== 'invalid') {
    await writeCookies(token, result.count);
    // A signed-in customer's cart follows them to other devices.
    const customer = await getCurrentCustomer();
    if (customer) await attachCartToCustomer(token, customer.id);
  }
  return result;
}

export async function setQuantityAction(productId: string, quantity: number): Promise<number> {
  const jar = await cookies();
  const token = jar.get(CART_COOKIE)?.value;
  if (!isCartToken(token) || typeof productId !== 'string') return 0;
  if (!limiter.allow(token)) return Number(jar.get(CART_COUNT_COOKIE)?.value) || 0;
  const count = (await setQuantity(token, productId, Number(quantity))) ?? 0;
  await writeCookies(token, count);
  return count;
}
