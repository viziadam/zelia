import { randomUUID } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import { parseConsentRequest } from '@/domain/legal';
import { isLocale } from '@/i18n/routing';
import { logCookieConsent } from '@/server/legal/consent';
import { RateLimiter } from '@/server/rate-limit';

export const dynamic = 'force-dynamic';

const limiter = new RateLimiter(30, 10 * 60_000);
const VISITOR_COOKIE = 'visitor_id';
const MAX_BODY = 512;

/**
 * Logs a cookie-banner decision (SPEC 8.1): when, to what, with which text. The visitor is an
 * anonymous random id in an httpOnly cookie; nothing else about them is stored.
 */
export async function POST(request: Request) {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  if (!limiter.allow(ip)) return new Response(null, { status: 429 });
  const raw = await request.text();
  if (raw.length > MAX_BODY) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const choice = parseConsentRequest(body);
  const locale = (body as { locale?: unknown }).locale;
  if (!choice || typeof locale !== 'string' || !isLocale(locale))
    return new Response(null, { status: 400 });

  const jar = await cookies();
  let visitor = jar.get(VISITOR_COOKIE)?.value;
  if (!visitor || !/^[0-9a-f-]{36}$/.test(visitor)) {
    visitor = randomUUID();
    jar.set(VISITOR_COOKIE, visitor, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  await logCookieConsent({ subject: `visitor:${visitor}`, choice, locale });
  return new Response(null, { status: 204 });
}
