import type { GscApiRow } from '@/domain/growth/gsc';
import { GoogleApiError, googleMockEnabled } from '@/server/connectors/google';

export type GscQuery = {
  accessToken: string;
  /** Search Console property: `sc-domain:example.ro` or a URL prefix. */
  site: string;
  /** One day, `YYYY-MM-DD`. */
  day: string;
  rowLimit: number;
};

/** Search Console `searchAnalytics.query` for one day, split by page, query, country and device. */
export interface GscApi {
  readonly id: 'google' | 'mock';
  queryDay(q: GscQuery): Promise<GscApiRow[]>;
}

const ENDPOINT = 'https://www.googleapis.com/webmasters/v3/sites';

export function createGscApi(fetchImpl: typeof fetch = fetch): GscApi {
  return {
    id: 'google',
    async queryDay({ accessToken, site, day, rowLimit }) {
      let res: Response;
      try {
        res = await fetchImpl(`${ENDPOINT}/${encodeURIComponent(site)}/searchAnalytics/query`, {
          method: 'POST',
          headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            startDate: day,
            endDate: day,
            dimensions: ['page', 'query', 'country', 'device'],
            rowLimit,
            dataState: 'final',
          }),
          signal: AbortSignal.timeout(60_000),
        });
      } catch {
        throw new GoogleApiError('network');
      }
      const body = (await res.json().catch(() => null)) as {
        rows?: GscApiRow[];
        error?: { errors?: { reason?: string }[]; status?: string };
      } | null;
      if (res.ok) return body?.rows ?? [];
      const reason = body?.error?.errors?.[0]?.reason ?? body?.error?.status ?? '';
      if (res.status === 429 || /quota|rateLimit|RESOURCE_EXHAUSTED/i.test(reason))
        throw new GoogleApiError('quota', res.status);
      if (res.status === 401 || res.status === 403) throw new GoogleApiError('auth', res.status);
      throw new GoogleApiError('http', res.status);
    },
  };
}

const QUERIES = [
  'geanta de mana avion',
  'troler cabina 40x30x20',
  'rucsac laptop',
  'kézipoggyász méret',
  'női táska',
  'cabin bag size',
  'geanta de umar piele',
  'bőrönd szett',
];
const PAGES = [
  '/',
  '/genti',
  '/calatorie',
  '/hu/taskak',
  '/en/bags',
  '/ghiduri/bagaj-de-mana-wizz-air',
];
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * Deterministic fixture data for tests and development: the same day always gives the same rows. With
 * `failAfterCalls` the Nth call and every one after it fail like an exhausted quota.
 */
export function createMockGscApi(
  opts: { failAfterCalls?: number; origin?: string } = {},
): GscApi & {
  calls: number;
} {
  const origin = opts.origin ?? 'https://zellia.ro';
  const api = {
    id: 'mock' as const,
    calls: 0,
    async queryDay({ day, rowLimit }: GscQuery) {
      api.calls += 1;
      if (opts.failAfterCalls !== undefined && api.calls > opts.failAfterCalls)
        throw new GoogleApiError('quota', 429);
      const rows: GscApiRow[] = [];
      for (const [i, query] of QUERIES.entries()) {
        const page = PAGES[hash(`${day}${query}`) % PAGES.length]!;
        const impressions = 20 + (hash(`${day}|${query}|i`) % 400);
        const clicks = hash(`${day}|${query}|c`) % Math.max(2, Math.round(impressions / 12));
        rows.push({
          keys: [
            `${origin}${page}`,
            query,
            i % 3 === 0 ? 'hun' : 'rou',
            i % 2 ? 'MOBILE' : 'DESKTOP',
          ],
          clicks,
          impressions,
          ctr: clicks / impressions,
          position: 3 + (hash(`${day}|${query}|p`) % 150) / 10,
        });
      }
      return rows.slice(0, rowLimit);
    },
  };
  return api;
}

export const getGscApi = (): GscApi => (googleMockEnabled() ? createMockGscApi() : createGscApi());
