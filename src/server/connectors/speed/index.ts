import type { FormFactor } from '@/domain/growth/speed';
import { GoogleApiError, googleMockEnabled } from '@/server/connectors/google';

/** The Chrome UX Report: real Chrome users' 28-day p75 for an origin or a URL. A missing record is a normal answer. */
export interface CruxApi {
  readonly id: 'google' | 'mock';
  /** The raw response body, or null when Google has no data for the target (404). */
  query(a: {
    apiKey: string;
    target: { origin: string } | { url: string };
    formFactor: FormFactor;
  }): Promise<unknown | null>;
}

/** PageSpeed Insights v5: a Lighthouse lab run on Google's servers. */
export interface PsiApi {
  readonly id: 'google' | 'mock';
  run(a: { apiKey: string; url: string; strategy: 'mobile' | 'desktop' }): Promise<unknown>;
}

async function send(fetchImpl: typeof fetch, url: string, init?: RequestInit, timeout = 30_000) {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeout) });
  } catch {
    throw new GoogleApiError('network');
  }
  const body: unknown = await res.json().catch(() => null);
  return { res, body };
}

const fail = (status: number, body: unknown): never => {
  const s = (body as { error?: { status?: string } } | null)?.error?.status;
  if (status === 429 || s === 'RESOURCE_EXHAUSTED') throw new GoogleApiError('quota', status);
  if (status === 401 || status === 403 || status === 400) throw new GoogleApiError('auth', status);
  throw new GoogleApiError('http', status);
};

export function createCruxApi(fetchImpl: typeof fetch = fetch): CruxApi {
  return {
    id: 'google',
    async query({ apiKey, target, formFactor }) {
      const { res, body } = await send(
        fetchImpl,
        `https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...target, formFactor: formFactor.toUpperCase() }),
        },
      );
      if (res.ok) return body;
      if (res.status === 404) return null;
      return fail(res.status, body);
    },
  };
}

export function createPsiApi(fetchImpl: typeof fetch = fetch): PsiApi {
  return {
    id: 'google',
    async run({ apiKey, url, strategy }) {
      const q = new URLSearchParams({ url, strategy, key: apiKey });
      for (const c of ['performance', 'accessibility', 'seo', 'best-practices'])
        q.append('category', c);
      const { res, body } = await send(
        fetchImpl,
        `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${q}`,
        undefined,
        120_000,
      );
      if (res.ok) return body;
      return fail(res.status, body);
    },
  };
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** Fixture CrUX data (stable per target). A URL target with `/rare` in it has no record, like a low-traffic page. */
export function createMockCruxApi(): CruxApi & { calls: number } {
  const api = {
    id: 'mock' as const,
    calls: 0,
    async query({ target, formFactor }: Parameters<CruxApi['query']>[0]) {
      api.calls += 1;
      const id = 'url' in target ? target.url : target.origin;
      if (id.includes('/rare')) return null;
      const h = hash(`${id}${formFactor}`);
      const p75 = (v: number | string) => ({ percentiles: { p75: v } });
      return {
        record: {
          metrics: {
            largest_contentful_paint: p75(1800 + (h % 1800)),
            interaction_to_next_paint: p75(90 + (h % 200)),
            cumulative_layout_shift: p75(((h % 20) / 100).toFixed(2)),
            first_contentful_paint: p75(1200 + (h % 900)),
            experimental_time_to_first_byte: p75(400 + (h % 500)),
          },
        },
      };
    },
  };
  return api;
}

export function createMockPsiApi(): PsiApi & { calls: number } {
  const api = {
    id: 'mock' as const,
    calls: 0,
    async run({ url, strategy }: Parameters<PsiApi['run']>[0]) {
      api.calls += 1;
      const h = hash(`${url}${strategy}`);
      return {
        lighthouseResult: {
          categories: {
            performance: { score: (88 + (h % 12)) / 100 },
            accessibility: { score: 1 },
            seo: { score: 0.92 },
            'best-practices': { score: 0.96 },
          },
          audits: {
            'largest-contentful-paint': { numericValue: 2200 + (h % 900) },
            'total-blocking-time': { numericValue: 60 + (h % 120) },
            'cumulative-layout-shift': { numericValue: (h % 10) / 100 },
          },
        },
      };
    },
  };
  return api;
}

export const getCruxApi = (): CruxApi =>
  googleMockEnabled() ? createMockCruxApi() : createCruxApi();
export const getPsiApi = (): PsiApi => (googleMockEnabled() ? createMockPsiApi() : createPsiApi());
