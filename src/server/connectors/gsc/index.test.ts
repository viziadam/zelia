import { describe, expect, it } from 'vitest';
import { createGscApi, createMockGscApi } from './index';

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe('real Search Console API (fake fetch)', () => {
  it('posts one day split by page, query, country and device', async () => {
    let seen: { url: string; body: Record<string, unknown>; auth: string } | undefined;
    const f = (async (url: string, init: RequestInit) => {
      seen = {
        url,
        body: JSON.parse(init.body as string),
        auth: (init.headers as Record<string, string>).authorization!,
      };
      return res(200, { rows: [{ keys: ['a', 'b', 'c', 'd'] }] });
    }) as unknown as typeof fetch;
    const rows = await createGscApi(f).queryDay({
      accessToken: 'tok',
      site: 'sc-domain:zellia.ro',
      day: '2026-12-01',
      rowLimit: 5000,
    });
    expect(rows).toHaveLength(1);
    expect(seen!.url).toBe(
      'https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Azellia.ro/searchAnalytics/query',
    );
    expect(seen!.body).toMatchObject({
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      dimensions: ['page', 'query', 'country', 'device'],
      rowLimit: 5000,
    });
    expect(seen!.auth).toBe('Bearer tok');
  });

  it('returns no rows for a day without data and maps errors', async () => {
    const q = { accessToken: 't', site: 's', day: '2026-12-01', rowLimit: 10 };
    const call = (r: Response) =>
      createGscApi((async () => r) as unknown as typeof fetch).queryDay(q);
    expect(await call(res(200, {}))).toEqual([]);
    await expect(call(res(429, {}))).rejects.toMatchObject({ code: 'quota' });
    await expect(
      call(res(403, { error: { errors: [{ reason: 'rateLimitExceeded' }] } })),
    ).rejects.toMatchObject({ code: 'quota' });
    await expect(call(res(403, {}))).rejects.toMatchObject({ code: 'auth' });
    await expect(call(res(500, {}))).rejects.toMatchObject({ code: 'http' });
  });
});

describe('mock Search Console API', () => {
  it('gives the same rows for the same day', async () => {
    const api = createMockGscApi();
    const q = { accessToken: 't', site: 's', day: '2026-12-01', rowLimit: 100 };
    expect(await api.queryDay(q)).toEqual(await api.queryDay(q));
    expect((await api.queryDay({ ...q, rowLimit: 3 })).length).toBe(3);
  });
});
