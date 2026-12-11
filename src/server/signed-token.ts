import { createHmac } from 'node:crypto';
import { safeEqual } from '@/server/crypto';

const key = (): string => {
  const k = process.env.AUTH_SECRET;
  if (k) return k;
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_SECRET is not set');
  return 'development-only-signing-key';
};

/**
 * A link token that proves the shop issued it: `<id>.<HMAC of purpose and id>`. Needs no storage and
 * is bound to one purpose, so an unsubscribe token cannot be used as a review token. The id must not
 * contain a dot (ids here are cuids).
 */
export function signToken(purpose: string, id: string): string {
  const mac = createHmac('sha256', key()).update(`${purpose}:${id}`).digest('base64url');
  return `${id}.${mac}`;
}

/** The id inside a genuine token of this purpose, otherwise null. */
export function verifyToken(purpose: string, token: unknown): string | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const [id, mac] = token.split('.');
  if (!id || !mac) return null;
  return safeEqual(signToken(purpose, id), token) ? id : null;
}
