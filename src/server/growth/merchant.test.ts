import { describe, expect, it } from 'vitest';
import { GoogleApiError } from '@/server/connectors/google';
import {
  createMerchantApi,
  createMockMerchantApi,
  type MerchantApi,
} from '@/server/connectors/merchant';
import { collectMerchant, type MerchantSnapshot, type MerchantStore } from './merchant';

function memoryStore() {
  const days = new Map<string, { rows: unknown[]; snapshot: MerchantSnapshot }>();
  const store: MerchantStore = {
    async saveDay(day, rows, snapshot) {
      days.set(day, { rows, snapshot }); // replace, like the real store
    },
  };
  return { store, days };
}
const run = (api: MerchantApi, store: MerchantStore, day = '2026-12-20') =>
  collectMerchant({ api, store, accessToken: 't', merchantId: '123456', day });

describe('collectMerchant', () => {
  it('reads every page and stores the counts and the flagged products', async () => {
    const skus = Array.from({ length: 7 }, (_, i) => `SKU-${i}`);
    const api = createMockMerchantApi({ skus: async () => skus, pageSize: 3 });
    const { store, days } = memoryStore();
    const r = await run(api, store);
    expect(api.calls).toBe(3); // 3 + 3 + 1
    expect(r).toEqual({ pages: 3, products: 7, errors: 1, stopped: null });
    const saved = days.get('2026-12-20')!;
    expect(saved.snapshot.summary).toMatchObject({
      total: 7,
      approved: 5,
      demoted: 1,
      disapproved: 1,
      productErrors: 1,
    });
    // Only the products with a problem are kept, with the issue to show.
    expect(saved.snapshot.products.map((p) => p.offerId)).toEqual(['SKU-1', 'SKU-2']);
    expect(saved.snapshot.products[0]!.issues[0]!.code).toBe('image_link_broken');
  });

  it('a repeated run for the same day replaces instead of duplicating', async () => {
    const api = createMockMerchantApi({ skus: async () => ['A', 'B', 'C'] });
    const { store, days } = memoryStore();
    await run(api, store);
    await run(api, store);
    expect(days.size).toBe(1);
  });

  it('stores nothing when Google fails halfway, and says why', async () => {
    const failing: MerchantApi = {
      id: 'mock',
      async listProducts({ pageToken }) {
        if (pageToken) throw new GoogleApiError('quota', 429);
        return { raw: { products: [] }, nextPageToken: '1' };
      },
    };
    const { store, days } = memoryStore();
    expect(await run(failing, store)).toMatchObject({ stopped: 'quota', products: 0 });
    expect(days.size).toBe(0);
    const denied: MerchantApi = {
      id: 'mock',
      async listProducts() {
        throw new GoogleApiError('auth', 403);
      },
    };
    expect((await run(denied, store)).stopped).toBe('auth');
  });
});

describe('createMerchantApi (injected fetch, no network)', () => {
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const q = { accessToken: 'tok', merchantId: '123456', pageToken: null };

  it('calls the v1 products endpoint with the bearer token and the page token', async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const api = createMerchantApi(async (input, init) => {
      seen.push({
        url: String(input),
        auth: new Headers(init?.headers).get('authorization'),
      });
      return json(200, { products: [], nextPageToken: 'next' });
    });
    const r = await api.listProducts(q);
    expect(r.nextPageToken).toBe('next');
    await api.listProducts({ ...q, pageToken: 'next' });
    expect(seen[0]!.url).toContain(
      'merchantapi.googleapis.com/products/v1/accounts/123456/products',
    );
    expect(seen[0]!.url).toContain('pageSize=250');
    expect(seen[1]!.url).toContain('pageToken=next');
    expect(seen[0]!.auth).toBe('Bearer tok');
  });

  it('maps the failures to quota, auth and a plain http error', async () => {
    const code = async (status: number, body: unknown = {}) =>
      createMerchantApi(async () => json(status, body))
        .listProducts(q)
        .catch((e: GoogleApiError) => e.code);
    expect(await code(429)).toBe('quota');
    expect(await code(403)).toBe('auth');
    expect(await code(500)).toBe('http');
    const net = createMerchantApi(async () => {
      throw new Error('boom');
    });
    expect(await net.listProducts(q).catch((e: GoogleApiError) => e.code)).toBe('network');
  });
});
