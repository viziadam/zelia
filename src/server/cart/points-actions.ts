'use server';

import { cookies } from 'next/headers';
import { isLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { CART_COOKIE, getCartView, isCartToken } from './cart';

export type PointsActionResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'not_signed_in' | 'empty' | 'below_minimum' | 'above_maximum' | 'invalid';
    };

/**
 * Sets how many loyalty points the signed-in shopper wants to pay with in this cart. The number is
 * checked against the real balance and the cart; the order checks it again when it is placed.
 */
export async function setPointsAction(
  locale: string,
  requested: number,
): Promise<PointsActionResult> {
  const token = (await cookies()).get(CART_COOKIE)?.value;
  if (!isCartToken(token) || !isLocale(locale)) return { ok: false, reason: 'empty' };
  if (!Number.isInteger(requested) || requested < 0 || requested > 1_000_000)
    return { ok: false, reason: 'invalid' };
  const cart = await prisma.cart.findUnique({
    where: { token },
    select: { customerId: true, pointsToRedeem: true, _count: { select: { items: true } } },
  });
  if (!cart || cart._count.items === 0) return { ok: false, reason: 'empty' };
  if (!cart.customerId) return { ok: false, reason: 'not_signed_in' };
  if (requested > 0) {
    // Judged on the cart as it would be without points, so the cap does not depend on what is stored.
    await prisma.cart.update({ where: { token }, data: { pointsToRedeem: 0 } });
    const view = await getCartView(token, locale);
    const l = view?.loyalty;
    const reason =
      !l || l.maxPoints <= 0 || requested > l.maxPoints
        ? 'above_maximum'
        : requested < l.minPoints
          ? 'below_minimum'
          : null;
    if (reason) {
      await prisma.cart.update({ where: { token }, data: { pointsToRedeem: cart.pointsToRedeem } });
      return { ok: false, reason };
    }
  }
  await prisma.cart.update({ where: { token }, data: { pointsToRedeem: requested } });
  return { ok: true };
}
