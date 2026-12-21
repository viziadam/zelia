/**
 * Meta (Facebook page and Instagram professional account) behind an adapter (S9.4): publishing a photo post,
 * the Instagram publishing limit and the results of a post. The live adapter calls graph.facebook.com with a
 * page access token; the mock keeps everything in memory. Without a token nothing is connected.
 */
import { parseMetrics, type PostMetrics, type PublishQuota } from '@/domain/growth/social';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { prisma } from '@/server/db';
import { ensureMetaConnection } from '@/server/suppliers/runs';

export type MetaErrorCode = 'unauthorized' | 'rejected' | 'unavailable';
export class MetaError extends Error {
  constructor(
    readonly code: MetaErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type MetaPublish = { imageUrl: string; caption: string };

export interface MetaAdapter {
  readonly kind: 'live' | 'mock';
  /** Whether the token works for the page. */
  ping(): Promise<boolean>;
  /** The Instagram account's publishing limit in the last 24 hours. */
  instagramQuota(): Promise<PublishQuota>;
  publishFacebook(p: MetaPublish): Promise<string>;
  publishInstagram(p: MetaPublish): Promise<string>;
  metrics(platform: 'facebook' | 'instagram', externalId: string): Promise<PostMetrics>;
}

export type MetaConfig = { pageId: string; igUserId: string };

// ---- live ------------------------------------------------------------------------------------------------------

const BASE = 'https://graph.facebook.com/v21.0';
type Fetch = typeof fetch;

export function createLiveMeta(
  token: string,
  cfg: MetaConfig,
  fetchImpl: Fetch = fetch,
): MetaAdapter {
  async function call(method: 'GET' | 'POST', path: string, params: Record<string, string> = {}) {
    const query = new URLSearchParams({ ...params, access_token: token });
    let res: Response;
    try {
      res = await fetchImpl(`${BASE}${path}${method === 'GET' ? `?${query}` : ''}`, {
        method,
        headers: method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {},
        body: method === 'POST' ? query.toString() : undefined,
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new MetaError('unavailable', 'Meta is not reachable');
    }
    if (res.status === 401 || res.status === 403)
      throw new MetaError('unauthorized', 'Meta token refused');
    if (res.status >= 500 || res.status === 429)
      throw new MetaError('unavailable', `Meta ${res.status}`);
    if (!res.ok) throw new MetaError('rejected', `Meta ${res.status}`);
    return (await res.json().catch(() => ({}))) as Record<string, unknown>;
  }
  const id = (r: Record<string, unknown>, key = 'id'): string => {
    const v = r[key];
    if (typeof v !== 'string' || !v) throw new MetaError('rejected', 'Meta answered without an id');
    return v;
  };
  const total = (r: unknown): number =>
    ((r as { summary?: { total_count?: unknown } } | undefined)?.summary?.total_count as number) ??
    0;
  return {
    kind: 'live',
    async ping() {
      try {
        await call('GET', `/${cfg.pageId}`, { fields: 'id' });
        return true;
      } catch (e) {
        if (e instanceof MetaError && e.code === 'unauthorized') return false;
        throw e;
      }
    },
    async instagramQuota() {
      const r = (await call('GET', `/${cfg.igUserId}/content_publishing_limit`, {
        fields: 'quota_usage,config',
      })) as { data?: { quota_usage?: unknown; config?: { quota_total?: unknown } }[] };
      const d = r.data?.[0];
      return {
        usage: typeof d?.quota_usage === 'number' ? d.quota_usage : 0,
        total: typeof d?.config?.quota_total === 'number' ? d.config.quota_total : 25,
      };
    },
    async publishFacebook(p) {
      const r = await call('POST', `/${cfg.pageId}/photos`, {
        url: p.imageUrl,
        caption: p.caption,
      });
      return typeof r.post_id === 'string' ? r.post_id : id(r);
    },
    async publishInstagram(p) {
      const container = id(
        await call('POST', `/${cfg.igUserId}/media`, { image_url: p.imageUrl, caption: p.caption }),
      );
      return id(await call('POST', `/${cfg.igUserId}/media_publish`, { creation_id: container }));
    },
    async metrics(platform, externalId) {
      if (platform === 'facebook') {
        const r = await call('GET', `/${externalId}`, {
          fields: 'likes.summary(true),comments.summary(true),shares',
        });
        return parseMetrics({
          likes: total(r.likes),
          comments: total(r.comments),
          shares: (r.shares as { count?: unknown } | undefined)?.count,
        });
      }
      const r = await call('GET', `/${externalId}`, { fields: 'like_count,comments_count' });
      const ins = (await call('GET', `/${externalId}/insights`, { metric: 'reach' })) as {
        data?: { values?: { value?: unknown }[] }[];
      };
      return parseMetrics({
        likes: r.like_count,
        comments: r.comments_count,
        reach: ins.data?.[0]?.values?.[0]?.value,
      });
    },
  };
}

// ---- mock ------------------------------------------------------------------------------------------------------

export type MockMeta = MetaAdapter & {
  readonly calls: string[];
  readonly published: {
    platform: 'facebook' | 'instagram';
    id: string;
    imageUrl: string;
    caption: string;
  }[];
  quota: PublishQuota;
  /** Makes the next publish fail with this code (once). */
  failNext: MetaErrorCode | null;
};

export function createMockMeta(): MockMeta {
  let seq = 900;
  const m: MockMeta = {
    kind: 'mock',
    calls: [],
    published: [],
    quota: { usage: 0, total: 25 },
    failNext: null,
    async ping() {
      m.calls.push('ping');
      return true;
    },
    async instagramQuota() {
      m.calls.push('quota');
      return { ...m.quota };
    },
    async publishFacebook(p) {
      return publish('facebook', p);
    },
    async publishInstagram(p) {
      return publish('instagram', p);
    },
    async metrics(platform, externalId) {
      m.calls.push(`metrics:${externalId}`);
      return parseMetrics({
        reach: platform === 'instagram' ? 340 : 0,
        likes: 21,
        comments: 3,
        shares: 2,
      });
    },
  };
  async function publish(platform: 'facebook' | 'instagram', p: MetaPublish): Promise<string> {
    m.calls.push(`publish:${platform}`);
    if (m.failNext) {
      const code = m.failNext;
      m.failNext = null;
      throw new MetaError(code, 'mock failure');
    }
    // Meta fetches the image itself: a relative path would fail on the real API too
    if (!/^https?:\/\//.test(p.imageUrl))
      throw new MetaError('rejected', 'image url must be public');
    const id = `${platform === 'facebook' ? 'page_' : ''}${++seq}`;
    m.published.push({ platform, id, imageUrl: p.imageUrl, caption: p.caption });
    if (platform === 'instagram') m.quota.usage++;
    return id;
  }
  return m;
}

// ---- the connection --------------------------------------------------------------------------------------------

type Stored = { accessToken?: string };
function open(sealed: string | null | undefined): Stored {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    return {
      accessToken:
        typeof raw.accessToken === 'string' && raw.accessToken ? raw.accessToken : undefined,
    };
  } catch {
    return {};
  }
}

export const metaMockEnabled = (): boolean =>
  process.env.META_MOCK === '1' && process.env.NODE_ENV !== 'production';

const ID = /^\d{5,30}$/;

export async function getMetaConfig(): Promise<MetaConfig & { tokenSet: boolean }> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'META' } });
  const c = (row?.config ?? {}) as Partial<MetaConfig>;
  return {
    pageId: typeof c.pageId === 'string' ? c.pageId : '',
    igUserId: typeof c.igUserId === 'string' ? c.igUserId : '',
    tokenSet: open(row?.encryptedCredentials).accessToken !== undefined,
  };
}

/** Stores page and account ids and the token (an empty token keeps the stored one; `clear` removes it). */
export async function saveMeta(input: {
  accessToken: string;
  clear: boolean;
  pageId: string;
  igUserId: string;
}): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const errors: Record<string, string> = {};
  const pageId = input.pageId.trim();
  const igUserId = input.igUserId.trim();
  if (pageId && !ID.test(pageId)) errors.pageId = 'invalid';
  if (igUserId && !ID.test(igUserId)) errors.igUserId = 'invalid';
  const token = input.accessToken.trim();
  if (!input.clear && token && (token.length < 20 || token.length > 600 || /\s/.test(token)))
    errors.accessToken = 'invalid';
  if (Object.keys(errors).length) return { ok: false, errors };
  await ensureMetaConnection();
  await prisma.integrationConnection.update({
    where: { type: 'META' },
    data: {
      config: { pageId, igUserId },
      ...(input.clear
        ? { encryptedCredentials: null }
        : token
          ? { encryptedCredentials: encryptSecret(JSON.stringify({ accessToken: token })) }
          : {}),
      enabled: true,
      lastTestAt: null,
      lastTestOk: null,
    },
  });
  return { ok: true };
}

let shared: MockMeta | null = null;
export function sharedMockMeta(): MockMeta {
  return (shared ??= createMockMeta());
}
export function resetSharedMockMeta(): void {
  shared = null;
}

export type MetaMode = 'live' | 'mock' | 'not_connected';

/** The adapter, or null while nothing is connected: no token or no page means no Meta call. */
export async function getMeta(): Promise<MetaAdapter | null> {
  if (metaMockEnabled()) return sharedMockMeta();
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'META' } });
  const token = open(row?.encryptedCredentials).accessToken;
  const c = (row?.config ?? {}) as Partial<MetaConfig>;
  if (!token || !c.pageId) return null;
  return createLiveMeta(token, { pageId: c.pageId, igUserId: c.igUserId ?? '' });
}

export async function getMetaMode(): Promise<MetaMode> {
  if (metaMockEnabled()) return 'mock';
  return (await getMeta()) ? 'live' : 'not_connected';
}
