'use server';

import { headers } from 'next/headers';
import { validateReview, type ReviewErrors } from '@/domain/review';
import { isLocale } from '@/i18n/routing';
import { RateLimiter } from '@/server/rate-limit';
import { submitReview } from '@/server/reviews';

const limiter = new RateLimiter(10, 10 * 60_000);

export type SubmitReviewActionResult =
  | { ok: true }
  | {
      ok: false;
      code:
        | 'invalid_token'
        | 'not_delivered'
        | 'already_reviewed'
        | 'no_product'
        | 'validation'
        | 'rate_limited';
      errors?: ReviewErrors;
    };

export async function submitReviewAction(
  locale: string,
  token: string,
  input: { rating: number | null; title: string; body: string; authorName: string },
): Promise<SubmitReviewActionResult> {
  if (!isLocale(locale) || typeof token !== 'string') return { ok: false, code: 'invalid_token' };
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!limiter.allow(ip)) return { ok: false, code: 'rate_limited' };
  // cheap validation first, so a typo costs no database round trip
  const v = validateReview(input);
  if (!v.data) return { ok: false, code: 'validation', errors: v.errors };
  return submitReview({ token, input, locale });
}
