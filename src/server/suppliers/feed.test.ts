import { afterEach, describe, expect, it, vi } from 'vitest';
import { FEED_MAX_BYTES, fetchFeedText, feedHost } from './feed';

const creds = { url: 'https://feed.example.com/a.csv?t=1', headerName: 'X-Key', headerValue: 'k' };

const respond = (status: number, body: string, headers: Record<string, string> = {}) =>
  new Response(body, { status, headers });

afterEach(() => vi.unstubAllEnvs());

describe('fetchFeedText', () => {
  it('returns the text and sends the header to the feed host', async () => {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fake = (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), headers: init.headers as Record<string, string> });
      return respond(200, 'sku;quantity\nA;1');
    }) as unknown as typeof fetch;
    const r = await fetchFeedText(creds, fake);
    expect(r).toEqual({ ok: true, text: 'sku;quantity\nA;1' });
    expect(calls[0]!.headers['X-Key']).toBe('k');
  });

  it('follows a redirect but never sends the header to another host', async () => {
    const seen: Record<string, string>[] = [];
    const fake = (async (url: URL, init: RequestInit) => {
      seen.push(init.headers as Record<string, string>);
      return String(url).startsWith('https://feed.example.com')
        ? respond(302, '', { location: 'https://cdn.example.org/a.csv' })
        : respond(200, 'ok');
    }) as unknown as typeof fetch;
    expect((await fetchFeedText(creds, fake)).ok).toBe(true);
    expect(seen[0]!['X-Key']).toBe('k');
    expect(seen[1]!['X-Key']).toBeUndefined();
  });

  it('refuses a redirect into the internal network in production', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const fake = (async () =>
      respond(302, '', { location: 'http://169.254.169.254/latest' })) as unknown as typeof fetch;
    expect(await fetchFeedText(creds, fake)).toEqual({ ok: false, code: 'private_host' });
  });

  it('gives up after too many redirects, reports HTTP status and oversized bodies', async () => {
    const loop = (async () =>
      respond(302, '', { location: 'https://feed.example.com/b' })) as unknown as typeof fetch;
    expect(await fetchFeedText(creds, loop)).toEqual({ ok: false, code: 'network' });
    const nope = (async () => respond(503, 'x')) as unknown as typeof fetch;
    expect(await fetchFeedText(creds, nope)).toEqual({
      ok: false,
      code: 'http_error',
      status: 503,
    });
    const big = (async () =>
      respond(200, 'x', {
        'content-length': String(FEED_MAX_BYTES + 1),
      })) as unknown as typeof fetch;
    expect(await fetchFeedText(creds, big)).toEqual({ ok: false, code: 'too_large' });
  });

  it('maps a network failure and shows only the host of an address', async () => {
    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch;
    expect(await fetchFeedText(creds, down)).toEqual({ ok: false, code: 'network' });
    expect(feedHost(creds.url)).toBe('feed.example.com');
    expect(feedHost('not a url')).toBe('');
  });
});
