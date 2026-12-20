import { headers } from 'next/headers';
import { validateRumPayload } from '@/domain/rum';
import { RateLimiter } from '@/server/rate-limit';
import { recordRum } from '@/server/rum';

export const dynamic = 'force-dynamic';

const limiter = new RateLimiter(30, 60_000);
const MAX_BODY = 4096;

/**
 * Real-user performance beacon (S5.7). Anonymous: no cookie is read or set, the client IP is only used for
 * rate limiting in memory, and only histogram counts are stored. The browser sends it with `sendBeacon`
 * (text/plain), so the body is read as text.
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
  const sample = validateRumPayload(body);
  if (!sample) return new Response(null, { status: 400 });
  await recordRum(sample).catch(() => undefined);
  return new Response(null, { status: 204 });
}
