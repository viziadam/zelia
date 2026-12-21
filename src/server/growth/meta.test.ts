import { describe, expect, it } from 'vitest';
import { MetaError, createLiveMeta } from './meta';

type Call = { url: string; method: string; body: string };

function fixture(answers: Record<string, [number, unknown]>) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const key = `${init?.method ?? 'GET'} ${u.replace('https://graph.facebook.com/v21.0', '').split('?')[0]}`;
    calls.push({ url: u, method: init?.method ?? 'GET', body: String(init?.body ?? '') });
    const [status, body] = answers[key] ?? [404, {}];
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { impl, calls };
}
const cfg = { pageId: '1001', igUserId: '2002' };
const TOKEN = 'EAAB'.repeat(10);

describe('live Meta adapter (fixture responses, no network)', () => {
  it('publishes a photo to the page and returns the post id', async () => {
    const f = fixture({ 'POST /1001/photos': [200, { id: '55', post_id: '1001_55' }] });
    const id = await createLiveMeta(TOKEN, cfg, f.impl).publishFacebook({
      imageUrl: 'https://shop.example/a.jpg',
      caption: 'Salut',
    });
    expect(id).toBe('1001_55');
    const body = new URLSearchParams(f.calls[0]!.body);
    expect(body.get('url')).toBe('https://shop.example/a.jpg');
    expect(body.get('caption')).toBe('Salut');
    expect(body.get('access_token')).toBe(TOKEN);
  });

  it('publishes to Instagram in two steps: container, then publish', async () => {
    const f = fixture({
      'POST /2002/media': [200, { id: 'c1' }],
      'POST /2002/media_publish': [200, { id: 'm9' }],
    });
    const id = await createLiveMeta(TOKEN, cfg, f.impl).publishInstagram({
      imageUrl: 'https://shop.example/a.jpg',
      caption: 'Hi',
    });
    expect(id).toBe('m9');
    expect(new URLSearchParams(f.calls[0]!.body).get('image_url')).toBe(
      'https://shop.example/a.jpg',
    );
    expect(new URLSearchParams(f.calls[1]!.body).get('creation_id')).toBe('c1');
  });

  it('reads the publishing limit', async () => {
    const f = fixture({
      'GET /2002/content_publishing_limit': [
        200,
        { data: [{ quota_usage: 7, config: { quota_total: 50 } }] },
      ],
    });
    expect(await createLiveMeta(TOKEN, cfg, f.impl).instagramQuota()).toEqual({
      usage: 7,
      total: 50,
    });
  });

  it('reads the results of a Facebook and an Instagram post', async () => {
    const f = fixture({
      'GET /1001_55': [
        200,
        {
          likes: { summary: { total_count: 12 } },
          comments: { summary: { total_count: 2 } },
          shares: { count: 1 },
        },
      ],
      'GET /m9': [200, { like_count: 30, comments_count: 4 }],
      'GET /m9/insights': [200, { data: [{ values: [{ value: 410 }] }] }],
    });
    const meta = createLiveMeta(TOKEN, cfg, f.impl);
    expect(await meta.metrics('facebook', '1001_55')).toEqual({
      reach: 0,
      likes: 12,
      comments: 2,
      shares: 1,
    });
    expect(await meta.metrics('instagram', 'm9')).toEqual({
      reach: 410,
      likes: 30,
      comments: 4,
      shares: 0,
    });
  });

  it('tells a bad token, a rejection and an outage apart, and never puts the token in the message', async () => {
    const code = async (status: number) => {
      const f = fixture({ 'POST /1001/photos': [status, {}] });
      try {
        await createLiveMeta(TOKEN, cfg, f.impl).publishFacebook({
          imageUrl: 'https://x/a.jpg',
          caption: 'x',
        });
      } catch (e) {
        expect(e).toBeInstanceOf(MetaError);
        expect((e as Error).message).not.toContain(TOKEN);
        return (e as MetaError).code;
      }
    };
    expect(await code(401)).toBe('unauthorized');
    expect(await code(400)).toBe('rejected');
    expect(await code(500)).toBe('unavailable');
  });

  it('ping is false for a refused token', async () => {
    expect(await createLiveMeta(TOKEN, cfg, fixture({ 'GET /1001': [200, {}] }).impl).ping()).toBe(
      true,
    );
    expect(await createLiveMeta(TOKEN, cfg, fixture({ 'GET /1001': [403, {}] }).impl).ping()).toBe(
      false,
    );
  });
});
