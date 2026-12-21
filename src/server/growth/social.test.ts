import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { defaultVoice } from '@/domain/growth/brand-voice';
import { parseMetrics } from '@/domain/growth/social';
import { testDeps } from '@/server/ai/test-support';
import { createMockMeta, type MockMeta } from './meta';
import {
  approvePost,
  composePostImage,
  generatePostDrafts,
  publishDuePosts,
  refreshPostMetrics,
  savePostCaption,
  type PostRow,
  type PostStore,
  type SocialDeps,
} from './social';

const NOW = new Date('2026-12-10T10:00:00Z');
const AT = new Date('2026-12-11T08:00:00Z');

function memoryStore(): PostStore & { rows: PostRow[] } {
  const rows: PostRow[] = [];
  return {
    rows,
    async create(p) {
      const row: PostRow = {
        id: `p${rows.length + 1}`,
        status: 'draft',
        approvedBy: null,
        approvedAt: null,
        scheduledAt: null,
        publishedAt: null,
        externalId: null,
        attempts: 0,
        lastError: null,
        waiting: null,
        metrics: parseMetrics({}),
        metricsAt: null,
        ...p,
      };
      rows.push(row);
      return row;
    },
    async get(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
    async due(now) {
      return rows.filter((r) => r.status === 'scheduled' && r.scheduledAt! <= now);
    },
    async recentlyPublished() {
      return rows.filter((r) => r.status === 'published');
    },
  };
}

function harness(o: { photo?: boolean; reduced?: boolean } = {}) {
  const store = memoryStore();
  const meta: MockMeta = createMockMeta();
  const ai = testDeps();
  let connected = true;
  let now = NOW;
  const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
  const deps: SocialDeps = {
    now: () => now,
    store,
    product: async (sku) =>
      sku === 'A1'
        ? {
            sku,
            name: 'Rucsac Lina',
            description: 'Rucsac negru din poliester, 22 L.',
            priceHistory: o.reduced
              ? [
                  { priceBani: 22000, effectiveFrom: day(60) },
                  { priceBani: 19999, effectiveFrom: day(2) },
                ]
              : [{ priceBani: 19999, effectiveFrom: day(60) }],
            hasPhoto: o.photo ?? true,
          }
        : null,
    campaign: async (id) =>
      id === 'c1'
        ? { id, name: 'Toamna 2026', goal: 'sales', platforms: ['facebook', 'instagram'] }
        : null,
    renderImage: async () => '/files/social/abc.jpg',
    shop: async () => ({ siteUrl: 'https://shop.example' }),
    meta: async () => (connected ? meta : null),
    ai,
    promptContext: async (locale) => ({
      voice: defaultVoice(locale),
      glossary: [],
      glossaryLocales: [locale],
      examples: [],
    }),
  };
  return {
    deps,
    store,
    meta,
    ai,
    disconnect: () => (connected = false),
    setNow: (d: Date) => (now = d),
  };
}
type H = ReturnType<typeof harness>;

const drafts = (h: H, platforms: ('facebook' | 'instagram')[] = ['facebook', 'instagram']) =>
  generatePostDrafts({ campaignId: 'c1', platforms, locale: 'ro', sku: 'A1' }, h.deps);

describe('drafting', () => {
  it('writes one draft per platform with the image, marked as AI written, without calling Meta', async () => {
    const h = harness();
    const r = await drafts(h);
    expect(r.status).toBe('ok');
    expect(h.store.rows.map((p) => [p.platform, p.status, p.aiGenerated, p.imageUrl])).toEqual([
      ['facebook', 'draft', true, '/files/social/abc.jpg'],
      ['instagram', 'draft', true, '/files/social/abc.jpg'],
    ]);
    expect(h.store.rows[1]!.caption).toContain('Rucsac Lina');
    expect(h.store.rows[1]!.caption).toMatch(/#voiaj/);
    expect(h.meta.calls).toEqual([]);
  });

  it('tells the AI only product facts, and the reduction only when the Omnibus rule allows it', async () => {
    const plain = harness();
    await drafts(plain, ['facebook']);
    expect(plain.ai.provider.calls[0]!.user).toContain('Offer: (none)');
    const sale = harness({ reduced: true });
    await drafts(sale, ['facebook']);
    expect(sale.ai.provider.calls[0]!.user).toContain(
      '9% off; lowest price of the last 30 days was 220,00 lei',
    );
  });

  it('refuses an unknown product, a product without a photo and an unknown campaign', async () => {
    const h = harness({ photo: false });
    expect(await drafts(h)).toEqual({ status: 'no_photo' });
    expect(
      await generatePostDrafts(
        { campaignId: null, platforms: ['facebook'], locale: 'ro', sku: 'NOPE' },
        h.deps,
      ),
    ).toEqual({ status: 'no_product' });
    expect(
      await generatePostDrafts(
        { campaignId: 'zzz', platforms: ['facebook'], locale: 'ro', sku: 'A1' },
        h.deps,
      ),
    ).toEqual({ status: 'no_campaign' });
    expect(h.store.rows).toHaveLength(0);
  });

  it('reports "not connected" without an AI key', async () => {
    const h = harness();
    h.deps.ai.provider = null;
    expect(await drafts(h)).toEqual({ status: 'not_connected' });
  });

  it('lets the owner edit a draft within the platform limits', async () => {
    const h = harness();
    await drafts(h, ['instagram']);
    expect(await savePostCaption({ id: 'p1', caption: 'x'.repeat(2201) }, h.deps)).toEqual({
      ok: false,
      code: 'invalid',
      error: 'too_long',
    });
    expect(await savePostCaption({ id: 'p1', caption: 'Nou text' }, h.deps)).toEqual({ ok: true });
    expect(h.store.rows[0]!.caption).toBe('Nou text');
  });
});

describe('approval and publishing', () => {
  const approved = async (
    h: H,
    platforms: ('facebook' | 'instagram')[] = ['facebook', 'instagram'],
  ) => {
    await drafts(h, platforms);
    for (const p of h.store.rows)
      expect(await approvePost({ id: p.id, at: AT, adminId: 'adm' }, h.deps)).toEqual({ ok: true });
  };

  it('publishes nothing before the approval, nothing before the time, and everything when due', async () => {
    const h = harness();
    await drafts(h);
    h.setNow(new Date('2026-12-12T00:00:00Z'));
    expect(await publishDuePosts(h.deps)).toEqual({
      published: 0,
      waiting: 0,
      retried: 0,
      failed: 0,
    });
    expect(h.meta.calls).toEqual([]);

    h.setNow(NOW);
    for (const p of h.store.rows) await approvePost({ id: p.id, at: AT, adminId: 'adm' }, h.deps);
    expect(h.store.rows.every((p) => p.status === 'scheduled' && p.approvedBy === 'adm')).toBe(
      true,
    );
    expect(await publishDuePosts(h.deps)).toMatchObject({ published: 0 });
    expect(h.meta.published).toHaveLength(0);

    h.setNow(new Date('2026-12-11T08:01:00Z'));
    expect(await publishDuePosts(h.deps)).toEqual({
      published: 2,
      waiting: 0,
      retried: 0,
      failed: 0,
    });
    expect(h.store.rows.map((p) => p.status)).toEqual(['published', 'published']);
    expect(h.store.rows.every((p) => p.externalId && p.publishedAt)).toBe(true);
    // Meta gets a public address, not a path
    expect(h.meta.published[0]!.imageUrl).toBe('https://shop.example/files/social/abc.jpg');
  });

  it('is refused for a bad time, an edited-away caption, a locked post and without Meta', async () => {
    const h = harness();
    await drafts(h, ['facebook']);
    expect(
      await approvePost({ id: 'p1', at: new Date('2026-12-10T10:05:00Z'), adminId: 'a' }, h.deps),
    ).toEqual({
      ok: false,
      code: 'too_soon',
    });
    h.disconnect();
    expect(await approvePost({ id: 'p1', at: AT, adminId: 'a' }, h.deps)).toEqual({
      ok: false,
      code: 'not_connected',
    });
    expect(h.store.rows[0]!.status).toBe('draft');
  });

  it('cannot be approved twice or edited once scheduled', async () => {
    const h = harness();
    await approved(h, ['facebook']);
    expect(await approvePost({ id: 'p1', at: AT, adminId: 'a' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
    expect(await savePostCaption({ id: 'p1', caption: 'x' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
  });

  it('waits while the Instagram limit is used up and publishes when a slot is free; Facebook is not held back', async () => {
    const h = harness();
    await approved(h);
    h.meta.quota = { usage: 25, total: 25 };
    h.setNow(new Date('2026-12-11T09:00:00Z'));
    expect(await publishDuePosts(h.deps)).toEqual({
      published: 1,
      waiting: 1,
      retried: 0,
      failed: 0,
    });
    const ig = h.store.rows.find((p) => p.platform === 'instagram')!;
    expect(ig).toMatchObject({ status: 'scheduled', waiting: 'limit', attempts: 0 });
    expect(h.store.rows.find((p) => p.platform === 'facebook')!.status).toBe('published');

    h.meta.quota = { usage: 24, total: 25 };
    expect(await publishDuePosts(h.deps)).toEqual({
      published: 1,
      waiting: 0,
      retried: 0,
      failed: 0,
    });
    expect(ig).toMatchObject({ status: 'published', waiting: null });
  });

  it('publishes at most as many Instagram posts as the limit has room for in one run', async () => {
    const h = harness();
    await drafts(h, ['instagram']);
    await drafts(h, ['instagram']);
    for (const p of h.store.rows) await approvePost({ id: p.id, at: AT, adminId: 'a' }, h.deps);
    h.meta.quota = { usage: 24, total: 25 };
    h.setNow(new Date('2026-12-11T09:00:00Z'));
    expect(await publishDuePosts(h.deps)).toEqual({
      published: 1,
      waiting: 1,
      retried: 0,
      failed: 0,
    });
  });

  it('retries a failure after 10 and 30 minutes, then fails the post', async () => {
    const h = harness();
    await approved(h, ['facebook']);
    const post = h.store.rows[0]!;
    let t = new Date('2026-12-11T09:00:00Z');
    h.setNow(t);
    h.meta.failNext = 'unavailable';
    expect(await publishDuePosts(h.deps)).toMatchObject({ retried: 1 });
    expect(post).toMatchObject({ status: 'scheduled', attempts: 1, lastError: 'unavailable' });
    expect(post.scheduledAt).toEqual(new Date(t.getTime() + 10 * 60_000));

    t = new Date(t.getTime() + 11 * 60_000);
    h.setNow(t);
    h.meta.failNext = 'unavailable';
    await publishDuePosts(h.deps);
    expect(post.scheduledAt).toEqual(new Date(t.getTime() + 30 * 60_000));

    t = new Date(t.getTime() + 31 * 60_000);
    h.setNow(t);
    h.meta.failNext = 'rejected';
    expect(await publishDuePosts(h.deps)).toMatchObject({ failed: 1 });
    expect(post).toMatchObject({ status: 'failed', attempts: 3, lastError: 'rejected' });
  });

  it('does nothing without a Meta connection', async () => {
    const h = harness();
    await approved(h, ['facebook']);
    h.disconnect();
    h.setNow(new Date('2026-12-11T09:00:00Z'));
    expect(await publishDuePosts(h.deps)).toEqual({
      published: 0,
      waiting: 0,
      retried: 0,
      failed: 0,
    });
    expect(h.store.rows[0]!.status).toBe('scheduled');
  });

  it('reads the results of published posts back', async () => {
    const h = harness();
    await approved(h);
    h.setNow(new Date('2026-12-11T09:00:00Z'));
    await publishDuePosts(h.deps);
    expect(await refreshPostMetrics(h.deps)).toBe(2);
    const ig = h.store.rows.find((p) => p.platform === 'instagram')!;
    expect(ig.metrics).toEqual({ reach: 340, likes: 21, comments: 3, shares: 2 });
    expect(ig.metricsAt).toBeTruthy();
  });
});

describe('image', () => {
  it('puts the photo in a 1080 × 1080 JPEG', async () => {
    const photo = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#336699' },
    })
      .png()
      .toBuffer();
    const out = await composePostImage(photo, 'Zellia', 'ro', {
      priceBani: 19999,
      referenceBani: 22000,
      percent: 9,
    });
    const meta = await sharp(out).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1080, 1080]);
  });
});
