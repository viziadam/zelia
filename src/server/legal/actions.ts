'use server';

import { headers } from 'next/headers';
import type { WithdrawalInput } from '@/domain/legal';
import { isLocale } from '@/i18n/routing';
import { RateLimiter } from '@/server/rate-limit';
import { submitWithdrawal, type WithdrawalResult } from './withdrawal';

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
