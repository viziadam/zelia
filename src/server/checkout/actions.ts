'use server';

import { cookies, headers } from 'next/headers';
import { after } from 'next/server';
import { getTranslations } from 'next-intl/server';
import { attributionForOrder } from '@/domain/growth/attribution';
import { validateCheckout, type CheckoutErrors, type CheckoutInput } from '@/domain/checkout';
import { formatRatePercent, isVatMode, vatDisplay } from '@/domain/vat';
import { isLocale } from '@/i18n/routing';
import { CART_COUNT_COOKIE } from '@/lib/cart-count';
import { CART_COOKIE, isCartToken } from '@/server/cart/cart';
import { sendOrderEmail } from '@/server/email/send-order-email';
import { isCardPaymentEnabled } from '@/server/payments';
import { getStoreInfo } from '@/server/store-settings';
import { getCurrentCustomer } from '@/server/customer-auth';
import { RateLimiter } from '@/server/rate-limit';
import { asInt, asString, getSettings } from '@/server/settings';
import { placeOrder, type PlaceOrderFailure } from './place-order';

// Placing orders is rare for a person; this only brakes scripts.
const limiter = new RateLimiter(8, 10 * 60_000);

const hostOf = (url: string): string | null => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

export type PlaceOrderActionResult =
  | { ok: true; publicId: string }
  | { ok: false; errors: CheckoutErrors; failure?: PlaceOrderFailure | 'rate_limited' };

export async function placeOrderAction(
  locale: string,
  input: CheckoutInput,
  /** First touch of the session from the browser (S6.3); cleaned and classified here. */
  touch?: unknown,
): Promise<PlaceOrderActionResult> {
  if (!isLocale(locale)) return { ok: false, errors: {}, failure: 'conflict' };
  const jar = await cookies();
  const token = jar.get(CART_COOKIE)?.value;
  if (!isCartToken(token)) return { ok: false, errors: {}, failure: 'empty_cart' };

  const { errors, data } = validateCheckout(input);
  if (!data) return { ok: false, errors };

  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!limiter.allow(`${ip}|${token}`)) return { ok: false, errors: {}, failure: 'rate_limited' };

  const settings = await getSettings(['vat.mode', 'vat.rateBps', 'vat.note.' + locale]);
  const mode = isVatMode(settings['vat.mode']) ? settings['vat.mode'] : 'HU_SUBJECT_EXEMPT';
  const rateBps = asInt(settings['vat.rateBps'], 2100);
  const t = await getTranslations({ locale, namespace: 'product.vat' });
  const vatNote =
    asString(settings['vat.note.' + locale]) ||
    t(vatDisplay(mode, rateBps).noteKey, { rate: formatRatePercent(rateBps) });

  const result = await placeOrder({
    token,
    locale,
    data,
    vatNote,
    cardEnabled: await isCardPaymentEnabled(),
    customerId: (await getCurrentCustomer())?.id ?? null,
    attribution: attributionForOrder(touch, hostOf((await getStoreInfo()).siteUrl)),
  });
  if (!result.ok) return { ok: false, errors: {}, failure: result.code };

  // The cart is gone; reset the cookies that pointed at it.
  jar.delete(CART_COOKIE);
  jar.set(CART_COUNT_COOKIE, '0', { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 });
  // Cash on delivery is confirmed right away; card orders get their mail once the payment succeeds.
  if (data.paymentMethod === 'COD') {
    const { publicId } = result;
    after(() => sendOrderEmail({ publicId }, 'order_confirmation'));
  }
  return { ok: true, publicId: result.publicId };
}
