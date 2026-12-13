'use server';

import { headers } from 'next/headers';
import { isLocale } from '@/i18n/routing';
import { isEmail, normalizeEmail } from '@/domain/account';
import { requestSubscription, type SubscribeSource } from '@/server/newsletter';
import { RateLimiter } from '@/server/rate-limit';

const ipLimiter = new RateLimiter(5, 10 * 60_000);
const mailLimiter = new RateLimiter(3, 60 * 60_000);
const SOURCES: readonly SubscribeSource[] = ['footer', 'homepage'];

export type SubscribeResult = { ok: true } | { ok: false; error: 'invalid' | 'rate_limited' };

/**
 * Footer / homepage sign-up. Once the address looks valid the answer is always "check your inbox",
 * whether the address is new, pending, subscribed or the mail could not be sent: the form must not
 * reveal who is on the list.
 */
export async function subscribeNewsletterAction(
  locale: string,
  email: string,
  source: string,
): Promise<SubscribeResult> {
  if (!isLocale(locale) || typeof email !== 'string') return { ok: false, error: 'invalid' };
  const address = normalizeEmail(email);
  if (!isEmail(address)) return { ok: false, error: 'invalid' };
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!ipLimiter.allow(ip) || !mailLimiter.allow(address)) {
    return { ok: false, error: 'rate_limited' };
  }
  const from = SOURCES.find((s) => s === source) ?? 'footer';
  await requestSubscription({ email: address, locale, source: from }).catch((err) => {
    console.error('[newsletter] subscribe failed:', err instanceof Error ? err.message : 'unknown');
  });
  return { ok: true };
}
