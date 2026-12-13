'use server';

import { headers } from 'next/headers';
import type { WithdrawalInput } from '@/domain/legal';
import { isLocale } from '@/i18n/routing';
import { RateLimiter } from '@/server/rate-limit';
import { getCurrentCustomer } from '@/server/customer-auth';
import { submitWithdrawal, withdrawFromAccountOrder, type WithdrawalResult } from './withdrawal';

const limiter = new RateLimiter(5, 10 * 60_000);

export type WithdrawalActionResult = WithdrawalResult | { ok: false; code: 'rate_limited' };

export async function submitWithdrawalAction(
  locale: string,
  input: WithdrawalInput,
): Promise<WithdrawalActionResult> {
  if (!isLocale(locale)) return { ok: false, code: 'invalid', errors: {} };
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!limiter.allow(ip)) return { ok: false, code: 'rate_limited' };
  return submitWithdrawal(
    {
      name: String(input?.name ?? ''),
      email: String(input?.email ?? ''),
      orderNumber: String(input?.orderNumber ?? ''),
      items: String(input?.items ?? ''),
      reason: String(input?.reason ?? ''),
    },
    locale,
  );
}

const accountLimiter = new RateLimiter(10, 10 * 60_000);

/** Withdrawal from the signed-in customer's own order page. */
export async function withdrawOrderAction(
  locale: string,
  publicId: string,
  extra: { items: string; reason: string },
): Promise<
  | { ok: true; moved: boolean }
  | { ok: false; code: 'not_signed_in' | 'not_found' | 'invalid' | 'rate_limited' }
> {
  if (!isLocale(locale) || !/^[A-Za-z0-9_-]{10,40}$/.test(String(publicId)))
    return { ok: false, code: 'invalid' };
  const customer = await getCurrentCustomer();
  if (!customer) return { ok: false, code: 'not_signed_in' };
  if (!accountLimiter.allow(customer.id)) return { ok: false, code: 'rate_limited' };
  return withdrawFromAccountOrder(
    customer.id,
    String(publicId),
    { items: String(extra?.items ?? ''), reason: String(extra?.reason ?? '') },
    locale,
  );
}
