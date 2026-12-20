import { describe, expect, it, vi } from 'vitest';
import { HttpIndexNowAdapter, MockIndexNowAdapter } from './indexnow';

const body = {
  host: 'shop.ro',
  key: 'abcdef12',
  keyLocation: 'https://shop.ro/abcdef12.txt',
  urlList: ['https://shop.ro/p/a'],
};

describe('HttpIndexNowAdapter', () => {
  it('posts the JSON body to the IndexNow endpoint and accepts 200 and 202', async () => {
    const f = vi.fn(async () => new Response(null, { status: 202 }));
    const r = await new HttpIndexNowAdapter(f as unknown as typeof fetch).submit(body);
    expect(r).toEqual({ ok: true, status: 202 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.indexnow.org/indexnow');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual(body);
  });
  it('reports a rejected key or a rate limit as not ok', async () => {
    for (const status of [403, 422, 429]) {
      const f = vi.fn(async () => new Response(null, { status }));
      const r = await new HttpIndexNowAdapter(f as unknown as typeof fetch).submit(body);
      expect(r).toEqual({ ok: false, status });
    }
  });
});

describe('MockIndexNowAdapter', () => {
  it('records submissions without sending anything', async () => {
    const m = new MockIndexNowAdapter();
    await m.submit(body);
    expect(m.submissions).toEqual([body]);
  });
});
