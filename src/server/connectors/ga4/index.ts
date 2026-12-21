import {
  GA4_API_METRICS,
  GA4_DIMENSIONS,
  GA4_ROW_LIMIT,
  type Ga4ApiRow,
} from '@/domain/growth/ga4';
import { GoogleApiError, googleMockEnabled } from '@/server/connectors/google';

export type Ga4Report = {
  accessToken: string;
  /** GA4 property id (digits). */
  property: string;
  startDate: string;
  endDate: string;
};

/** GA4 Data API `runReport`: sessions, users, engaged sessions, purchases and revenue per day, channel group and landing page. */
export interface Ga4Api {
  readonly id: 'google' | 'mock';
  runReport(r: Ga4Report): Promise<Ga4ApiRow[]>;
}

export function createGa4Api(fetchImpl: typeof fetch = fetch): Ga4Api {
  return {
    id: 'google',
    async runReport({ accessToken, property, startDate, endDate }) {
      let res: Response;
      try {
        res = await fetchImpl(
          `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(property)}:runReport`,
          {
            method: 'POST',
            headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
            body: JSON.stringify({
              dateRanges: [{ startDate, endDate }],
              dimensions: GA4_DIMENSIONS.map((name) => ({ name })),
              metrics: GA4_API_METRICS.map((name) => ({ name })),
              limit: GA4_ROW_LIMIT,
              keepEmptyRows: false,
            }),
            signal: AbortSignal.timeout(60_000),
          },
        );
      } catch {
        throw new GoogleApiError('network');
      }
      const body = (await res.json().catch(() => null)) as {
        rows?: Ga4ApiRow[];
        error?: { status?: string };
      } | null;
      if (res.ok) return body?.rows ?? [];
      if (res.status === 429 || body?.error?.status === 'RESOURCE_EXHAUSTED')
        throw new GoogleApiError('quota', res.status);
      if (res.status === 401 || res.status === 403) throw new GoogleApiError('auth', res.status);
      throw new GoogleApiError('http', res.status);
    },
  };
}

const GROUPS = ['Organic Search', 'Direct', 'Paid Search', 'Email', 'Organic Social', 'Referral'];
const LANDINGS = [
  '/',
  '/genti',
  '/hu/taskak',
  '/en/bags',
  '/p/geanta-de-umar-lina-piele-ecologica-negru-lina-neg',
];
const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const ymd = (d: string) => d.replaceAll('-', '');
const DAY = 86_400_000;

/** Deterministic fixture data: the same day always gives the same rows. `failWith` makes every call fail. */
export function createMockGa4Api(
  opts: { failWith?: GoogleApiError } = {},
): Ga4Api & { calls: number } {
  const api = {
    id: 'mock' as const,
    calls: 0,
    async runReport({ startDate, endDate }: Ga4Report) {
      api.calls += 1;
      if (opts.failWith) throw opts.failWith;
      const rows: Ga4ApiRow[] = [];
      for (let t = Date.parse(startDate); t <= Date.parse(endDate); t += DAY) {
        const day = new Date(t).toISOString().slice(0, 10);
        for (const [i, group] of GROUPS.entries()) {
          const landing = LANDINGS[hash(`${day}${group}`) % LANDINGS.length]!;
          const sessions = 5 + (hash(`${day}|${group}|s`) % 60);
          const purchases = hash(`${day}|${group}|p`) % 3 === 0 ? 1 : 0;
          rows.push({
            dimensionValues: [{ value: ymd(day) }, { value: group }, { value: landing }],
            metricValues: [
              String(sessions),
              String(Math.max(1, sessions - 2)),
              String(Math.round(sessions * 0.6)),
              String(purchases),
              (purchases * (150 + i * 20)).toFixed(2),
            ].map((value) => ({ value })),
          });
        }
      }
      return rows;
    },
  };
  return api;
}

export const getGa4Api = (): Ga4Api => (googleMockEnabled() ? createMockGa4Api() : createGa4Api());
