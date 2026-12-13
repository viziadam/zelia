'use server';

import { AuthError } from 'next-auth';
import { cookies, headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import {
  isEmail,
  normalizeEmail,
  validateAddress,
  validateProfile,
  validateRegistration,
  type AddressErrors,
  type AddressInput,
  type ProfileErrors,
  type ProfileInput,
  type RegistrationErrors,
  type RegistrationInput,
} from '@/domain/account';
import { getPathname } from '@/i18n/navigation';
import { isLocale, type AppLocale } from '@/i18n/routing';
import { CART_COUNT_COOKIE } from '@/lib/cart-count';
import {
  CART_COOKIE,
  CART_MAX_AGE_SECONDS,
  cartCount,
  isCartToken,
  setQuantity,
} from '@/server/cart/cart';
import { customerSignIn, customerSignOut, getCurrentCustomer } from '@/server/customer-auth';
import { prisma } from '@/server/db';
import { sendAccountEmail, absoluteUrl } from '@/server/email/send-account-email';
import { RateLimiter } from '@/server/rate-limit';
import {
  createPasswordReset,
  deleteAddress,
  mergeCartsOnLogin,
  registerCustomer,
  requestDeletion,
  resetPassword,
  saveAddress,
  toggleWishlist,
  updateProfile,
  wishlistProductIds,
  type AddressFailure,
  type ResetResult,
} from './customer';

const registerLimiter = new RateLimiter(10, 60 * 60_000);
const resetLimiter = new RateLimiter(5, 10 * 60_000);

const clientIp = async () =>
  (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

/** After a sign-in: the guest cart joins the account's cart, and the cart cookies follow. */
async function syncCartAfterLogin(customerId: string) {
  const jar = await cookies();
  const raw = jar.get(CART_COOKIE)?.value;
  const guest = isCartToken(raw) ? raw : null;
  const token = await mergeCartsOnLogin(customerId, guest);
  if (!token) return;
  const cart = await prisma.cart.findUnique({ where: { token }, select: { id: true } });
  const base = {
    path: '/',
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    maxAge: CART_MAX_AGE_SECONDS,
  };
  jar.set(CART_COOKIE, token, { ...base, httpOnly: true });
  jar.set(CART_COUNT_COOKIE, String(cart ? await cartCount(cart.id) : 0), base);
}

async function signInAs(email: string, password: string): Promise<boolean> {
  try {
    await customerSignIn('credentials', { email, password, redirect: false });
    return true;
  } catch (e) {
    if (e instanceof AuthError) return false;
    throw e;
  }
}

// ───────────── Registration, sign-in, sign-out ─────────────

export type RegisterActionResult =
  | { ok: true }
  | { ok: false; errors: RegistrationErrors; failure?: 'email_taken' | 'rate_limited' | 'signin' };

export async function registerAction(
  locale: string,
  input: RegistrationInput,
): Promise<RegisterActionResult> {
  if (!isLocale(locale)) return { ok: false, errors: {} };
  const { errors, data } = validateRegistration(input);
  if (!data) return { ok: false, errors };
  if (!registerLimiter.allow(await clientIp())) {
    return { ok: false, errors: {}, failure: 'rate_limited' };
  }
  const t = await getTranslations({ locale, namespace: 'account.register' });
  const result = await registerCustomer({ data, locale, consentText: t('terms') });
  if (!result.ok) return { ok: false, errors: {}, failure: result.code };
  if (!(await signInAs(data.email, data.password)))
    return { ok: false, errors: {}, failure: 'signin' };
  await syncCartAfterLogin(result.id);
  return { ok: true };
}

export type LoginActionResult = { ok: true } | { ok: false; error: 'invalid' };

export async function loginAction(email: string, password: string): Promise<LoginActionResult> {
  const normalized = normalizeEmail(email);
  if (!normalized || typeof password !== 'string' || !password)
    return { ok: false, error: 'invalid' };
  if (!(await signInAs(normalized, password))) return { ok: false, error: 'invalid' };
  const customer = await getCurrentCustomerFresh(normalized);
  if (customer) await syncCartAfterLogin(customer);
  return { ok: true };
}

async function getCurrentCustomerFresh(email: string): Promise<string | null> {
  // `getCurrentCustomer` is cached per request and was evaluated before the sign-in: look the id up directly.
  const c = await prisma.customer.findUnique({ where: { email }, select: { id: true } });
  return c?.id ?? null;
}

export async function logoutAction(): Promise<void> {
  await customerSignOut({ redirect: false });
}

// ───────────── Password reset ─────────────

export async function forgotPasswordAction(locale: string, email: string): Promise<{ ok: true }> {
  // The answer never depends on whether the address has an account.
  if (!isLocale(locale) || typeof email !== 'string') return { ok: true };
  const address = normalizeEmail(email);
  if (!isEmail(address)) return { ok: true };
  if (!resetLimiter.allow(`ip:${await clientIp()}`) || !resetLimiter.allow(`mail:${address}`)) {
    return { ok: true };
  }
  const reset = await createPasswordReset(address);
  if (reset) {
    const lang = reset.customer.locale as AppLocale;
    const path = getPathname({ locale: lang, href: '/account/reset-password' });
    await sendAccountEmail('password_reset', {
      to: address,
      locale: lang,
      firstName: reset.customer.firstName,
      url: await absoluteUrl(`${path}?token=${encodeURIComponent(reset.token)}`),
    });
  }
  return { ok: true };
}

export async function resetPasswordAction(
  token: string,
  password: string,
): Promise<{ ok: true } | { ok: false; error: Exclude<ResetResult, 'ok'> }> {
  if (typeof token !== 'string' || typeof password !== 'string') {
    return { ok: false, error: 'invalid_token' };
  }
  if (!resetLimiter.allow(`reset:${await clientIp()}`))
    return { ok: false, error: 'invalid_token' };
  const result = await resetPassword(token, password);
  return result === 'ok' ? { ok: true } : { ok: false, error: result };
}

// ───────────── Account data ─────────────

export type SaveProfileResult =
  { ok: true; locale: AppLocale } | { ok: false; errors: ProfileErrors };

export async function updateProfileAction(input: ProfileInput): Promise<SaveProfileResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, errors: {} };
  const { errors, data } = validateProfile(input);
  if (!data) return { ok: false, errors };
  await updateProfile(customer.id, data);
  return { ok: true, locale: data.locale };
}

export type SaveAddressResult =
  { ok: true } | { ok: false; errors: AddressErrors; failure?: AddressFailure | 'login_required' };

export async function saveAddressAction(
  input: AddressInput,
  addressId?: string,
): Promise<SaveAddressResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, errors: {}, failure: 'login_required' };
  const { errors, data } = validateAddress(input);
  if (!data) return { ok: false, errors };
  const result = await saveAddress(customer.id, data, addressId);
  return result.ok ? { ok: true } : { ok: false, errors: {}, failure: result.code };
}

export async function deleteAddressAction(addressId: string): Promise<boolean> {
  const customer = await getCurrentCustomer();
  return customer ? deleteAddress(customer.id, String(addressId)) : false;
}

export async function setDeletionRequestAction(cancel: boolean): Promise<boolean> {
  const customer = await getCurrentCustomer();
  if (!customer) return false;
  await requestDeletion(customer.id, cancel === true);
  return true;
}

// ───────────── Favourites ─────────────

/** The signed-in customer's saved product ids (empty for guests). */
export async function favoritesAction(): Promise<string[]> {
  const customer = await getCurrentCustomer();
  return customer ? wishlistProductIds(customer.id) : [];
}

export type FavoriteResult = { status: 'added' | 'removed' | 'login_required' | 'invalid' };

export async function toggleFavoriteAction(
  productId: string,
  want?: boolean,
): Promise<FavoriteResult> {
  const customer = await getCurrentCustomer();
  if (!customer) return { status: 'login_required' };
  if (typeof productId !== 'string') return { status: 'invalid' };
  const now = await toggleWishlist(
    customer.id,
    productId,
    typeof want === 'boolean' ? want : undefined,
  );
  if (now === null) return { status: 'invalid' };
  return { status: now ? 'added' : 'removed' };
}

/** Cart line → favourites: adds the product to the wish list and removes it from the cart. */
export async function moveToFavoritesAction(
  productId: string,
): Promise<{ status: 'moved' | 'login_required' | 'invalid'; count: number }> {
  const customer = await getCurrentCustomer();
  if (!customer) return { status: 'login_required', count: 0 };
  const jar = await cookies();
  const token = jar.get(CART_COOKIE)?.value;
  if (typeof productId !== 'string' || !isCartToken(token)) return { status: 'invalid', count: 0 };
  if ((await toggleWishlist(customer.id, productId, true)) === null) {
    return { status: 'invalid', count: 0 };
  }
  const count = (await setQuantity(token, productId, 0)) ?? 0;
  jar.set(CART_COUNT_COOKIE, String(count), {
    path: '/',
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: CART_MAX_AGE_SECONDS,
  });
  return { status: 'moved', count };
}
