'use server';

import { cookies, headers } from 'next/headers';
import { normalizeCouponCode, type CouponRejection } from '@/domain/coupon';
import { isLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { RateLimiter } from '@/server/rate-limit';
import { CART_COOKIE, getCartView, isCartToken } from './cart';

export type CouponActionResult =
  | { ok: true }
  | { ok: false; reason: CouponRejection | 'rate_limited' | 'empty'; minCartBani?: number };

// Guessing codes is the abuse to stop: a handful of tries a minute per cart and per address.
const byCart = new RateLimiter(8, 60_000);
const byIp = new RateLimiter(30, 60_000);

async function clientKey(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

/** Puts a coupon code on the cart if it applies to it right now; otherwise the cart is left as it was. */
export async function applyCouponAction(
  locale: string,
  rawCode: string,
): Promise<CouponActionResult> {
  const token = (await cookies()).get(CART_COOKIE)?.value;
  if (!isCartToken(token) || !isLocale(locale)) return { ok: false, reason: 'empty' };
  if (!byCart.allow(token) || !byIp.allow(await clientKey()))
    return { ok: false, reason: 'rate_limited' };
  const code = normalizeCouponCode(rawCode);
  if (!code) return { ok: false, reason: 'not_found' };
  const cart = await prisma.cart.findUnique({
    where: { token },
    select: { couponCode: true, _count: { select: { items: true } } },
  });
  if (!cart || cart._count.items === 0) return { ok: false, reason: 'empty' };

  await prisma.cart.update({ where: { token }, data: { couponCode: code } });
  const view = await getCartView(token, locale);
  if (view?.coupon) return { ok: true };
  // Not applicable: put back what was there before.
  await prisma.cart.update({ where: { token }, data: { couponCode: cart.couponCode } });
  const p = view?.couponProblem;
  return { ok: false, reason: p?.reason ?? 'not_found', minCartBani: p?.minCartBani };
}

export async function removeCouponAction(): Promise<{ ok: true }> {
  const token = (await cookies()).get(CART_COOKIE)?.value;
  if (isCartToken(token))
    await prisma.cart.updateMany({ where: { token }, data: { couponCode: null } });
  return { ok: true };
}
