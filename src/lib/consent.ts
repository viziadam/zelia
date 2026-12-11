export type ConsentState = {
  v: 1;
  necessary: true;
  statistics: boolean;
  marketing: boolean;
  ts: number;
};

export const CONSENT_COOKIE = 'cookie_consent';
export const CONSENT_MAX_AGE = 60 * 60 * 24 * 180;

export function makeConsent(
  statistics: boolean,
  marketing: boolean,
  now = Date.now(),
): ConsentState {
  return { v: 1, necessary: true, statistics, marketing, ts: now };
}

export function parseConsent(raw: string | undefined | null): ConsentState | null {
  if (!raw) return null;
  try {
    const o = JSON.parse(decodeURIComponent(raw));
    if (o?.v !== 1 || typeof o.statistics !== 'boolean' || typeof o.marketing !== 'boolean')
      return null;
    return makeConsent(o.statistics, o.marketing, Number(o.ts) || 0);
  } catch {
    return null;
  }
}

export function serializeConsent(c: ConsentState): string {
  return `${CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify(c))}; path=/; max-age=${CONSENT_MAX_AGE}; SameSite=Lax`;
}

export function readConsentFromCookieString(cookies: string): ConsentState | null {
  const part = cookies.split('; ').find((c) => c.startsWith(`${CONSENT_COOKIE}=`));
  return parseConsent(part?.slice(CONSENT_COOKIE.length + 1));
}
