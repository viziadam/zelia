/**
 * Facebook and Instagram posts (S9.4): AI caption + server-side image → owner edits → owner approves and picks the
 * time → the worker publishes through the Meta adapter when the post is due, waits while the account's publishing
 * limit is used up, retries a failure twice, and reads the results back. Nothing is published before the approval.
 * Dependencies are injected so the chain runs in unit tests with the in-memory store, the mock Meta and the mock AI.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import { checkSchedule } from '@/domain/growth/email-campaign';
import type { PriceFacts } from '@/domain/growth/quality-checks';
import {
  IMAGE_SIZE,
  PHOTO_BOX,
  afterFailure,
  canMovePost,
  hashtagLine,
  overlaySvg,
  parseMetrics,
  publishDecision,
  saleLabel,
  validateCaption,
  type ImageColors,
  type Platform,
  type PostMetrics,
  type PostStatus,
  type SaleLabel,
} from '@/domain/growth/social';
import { formatMoney } from '@/domain/money';
import type { PricePoint } from '@/domain/omnibus';
import type { Prisma } from '@/generated/prisma/client';
import { loadPromptContext, makeTask, type PromptContext } from '@/server/ai/prompt';
import { socialPostV1 } from '@/server/ai/prompts/social-post.v1';
import { runQualityGate } from '@/server/ai/quality-gate';
import { liveDeps, runAi, type AiDeps } from '@/server/ai/runner';
import { prisma } from '@/server/db';
import { readUpload, resolveUpload, saveImage } from '@/server/files';
import { getStoreInfo } from '@/server/store-settings';
import tokens from '../../../design-tokens.json';
import { getMeta, type MetaAdapter } from './meta';

export type PostRow = {
  id: string;
  campaignId: string | null;
  platform: Platform;
  locale: VoiceLocale;
  status: PostStatus;
  sku: string | null;
  caption: string;
  imageUrl: string | null;
  aiGenerated: boolean;
  aiJobId: string | null;
  issues: string[];
  approvedBy: string | null;
  approvedAt: Date | null;
  scheduledAt: Date | null;
  publishedAt: Date | null;
  externalId: string | null;
  attempts: number;
  lastError: string | null;
  waiting: string | null;
  metrics: PostMetrics;
  metricsAt: Date | null;
};

export type NewPost = Pick<
  PostRow,
  | 'campaignId'
  | 'platform'
  | 'locale'
  | 'sku'
  | 'caption'
  | 'imageUrl'
  | 'aiGenerated'
  | 'aiJobId'
  | 'issues'
>;
export type PostPatch = Partial<Omit<PostRow, 'id' | 'platform' | 'locale'>>;

export interface PostStore {
  create(p: NewPost): Promise<PostRow>;
  get(id: string): Promise<PostRow | null>;
  update(id: string, patch: PostPatch): Promise<void>;
  /** Scheduled posts whose time has come, oldest first. */
  due(now: Date): Promise<PostRow[]>;
  /** Posts published within the last two weeks, for the results. */
  recentlyPublished(now: Date): Promise<PostRow[]>;
}

export type SocialProduct = {
  sku: string;
  name: string;
  description: string;
  priceHistory: PricePoint[];
  /** Whether the product has a photo to build the image from. */
  hasPhoto: boolean;
};

export type SocialCampaign = { id: string; name: string; goal: string; platforms: Platform[] };

export type SocialDeps = {
  now(): Date;
  store: PostStore;
  product(sku: string, locale: VoiceLocale): Promise<SocialProduct | null>;
  campaign(id: string): Promise<SocialCampaign | null>;
  /** Builds the post image from the product photo and returns its public path. */
  renderImage(sku: string, locale: VoiceLocale, label: SaleLabel): Promise<string | null>;
  shop(): Promise<{ siteUrl: string }>;
  meta(): Promise<MetaAdapter | null>;
  ai: AiDeps;
  promptContext(locale: VoiceLocale): Promise<PromptContext>;
};

// ---- drafting ------------------------------------------------------------------------------------------------

export type DraftsResult =
  | { status: 'ok'; created: { id: string; platform: Platform; issues: string[] }[] }
  | { status: 'no_product' | 'no_photo' | 'no_campaign' | 'not_connected' | 'budget' | 'failed' };

export async function generatePostDrafts(
  a: { campaignId: string | null; platforms: Platform[]; locale: VoiceLocale; sku: string },
  deps: SocialDeps,
): Promise<DraftsResult> {
  const campaign = a.campaignId ? await deps.campaign(a.campaignId) : null;
  if (a.campaignId && !campaign) return { status: 'no_campaign' };
  const product = await deps.product(a.sku, a.locale);
  if (!product) return { status: 'no_product' };
  if (!product.hasPhoto) return { status: 'no_photo' };
  const label = saleLabel(product.priceHistory, deps.now());
  if (!label) return { status: 'no_product' };

  const imageUrl = await deps.renderImage(a.sku, a.locale, label);
  if (!imageUrl) return { status: 'no_photo' };

  const ctx = await deps.promptContext(a.locale);
  const prices: PriceFacts = {
    amounts: {
      RON: [label.priceBani, ...(label.referenceBani !== null ? [label.referenceBani] : [])],
      HUF: [],
    },
    percents: label.percent !== null ? [label.percent] : [],
  };
  const price = formatMoney(label.priceBani, a.locale);
  const offer =
    label.percent !== null && label.referenceBani !== null
      ? `${label.percent}% off; lowest price of the last 30 days was ${formatMoney(label.referenceBani, a.locale)}`
      : '';

  const created: { id: string; platform: Platform; issues: string[] }[] = [];
  for (const platform of a.platforms) {
    const out = await runAi(
      makeTask(socialPostV1, ctx),
      {
        locale: a.locale,
        platform,
        campaignName: campaign?.name ?? '',
        goal: campaign?.goal ?? '',
        product: { name: product.name, price, description: product.description },
        offer,
      },
      { now: true, deps: deps.ai },
    );
    if (out.status === 'skipped')
      return { status: out.reason === 'not_connected' ? 'not_connected' : 'budget' };
    if (out.status !== 'done') return { status: 'failed' };
    const tags = hashtagLine(out.output.hashtags, platform === 'instagram' ? 8 : 1);
    const caption = [out.output.caption.trim(), tags].filter(Boolean).join('\n\n');
    const gate = await runQualityGate(
      {
        channel: platform === 'instagram' ? 'social_ig' : 'social_fb',
        field: platform === 'instagram' ? 'ig_caption' : 'body',
        locale: a.locale,
        text: caption,
      },
      {
        facts: {
          prices,
          product: { text: `${product.name}\n${product.description}` },
          links: { ownHosts: [], requireUtm: false },
        },
        deps: deps.ai,
        voice: ctx.voice,
        glossary: ctx.glossary,
      },
    );
    const issues = [...gate.reasons];
    const lengthIssue = validateCaption(platform, caption);
    if (lengthIssue) issues.push(`caption:${lengthIssue}`);
    const row = await deps.store.create({
      campaignId: a.campaignId,
      platform,
      locale: a.locale,
      sku: a.sku,
      caption,
      imageUrl,
      aiGenerated: true,
      aiJobId: out.jobId,
      issues,
    });
    created.push({ id: row.id, platform, issues });
  }
  return { status: 'ok', created };
}

/** The owner's edit of a draft's caption. */
export async function savePostCaption(
  a: { id: string; caption: string },
  deps: Pick<SocialDeps, 'store'>,
): Promise<
  | { ok: true }
  | { ok: false; code: 'not_found' | 'locked' }
  | { ok: false; code: 'invalid'; error: string }
> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (row.status !== 'draft') return { ok: false, code: 'locked' };
  const error = validateCaption(row.platform, a.caption);
  if (error) return { ok: false, code: 'invalid', error };
  await deps.store.update(a.id, { caption: a.caption.trim(), issues: [] });
  return { ok: true };
}

// ---- approval --------------------------------------------------------------------------------------------------

export type ApprovePostResult =
  | { ok: true }
  | {
      ok: false;
      code:
        'not_found' | 'locked' | 'invalid' | 'no_image' | 'too_soon' | 'too_far' | 'not_connected';
    };

/** The owner's approval: the post is scheduled and the worker publishes it at that time, not before. */
export async function approvePost(
  a: { id: string; at: Date; adminId: string },
  deps: SocialDeps,
): Promise<ApprovePostResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (!canMovePost(row.status, 'scheduled')) return { ok: false, code: 'locked' };
  if (validateCaption(row.platform, row.caption)) return { ok: false, code: 'invalid' };
  if (!row.imageUrl) return { ok: false, code: 'no_image' };
  const when = checkSchedule(a.at, deps.now());
  if (when !== 'ok') return { ok: false, code: when === 'too_far' ? 'too_far' : 'too_soon' };
  if (!(await deps.meta())) return { ok: false, code: 'not_connected' };
  await deps.store.update(a.id, {
    status: 'scheduled',
    approvedBy: a.adminId,
    approvedAt: deps.now(),
    scheduledAt: a.at,
    attempts: 0,
    lastError: null,
    waiting: null,
  });
  return { ok: true };
}

// ---- publishing ------------------------------------------------------------------------------------------------

export type PublishRun = { published: number; waiting: number; retried: number; failed: number };

/**
 * Publishes the due posts. An Instagram post whose account limit is used up stays due and is tried again on the
 * next run (no attempt is used up); another failure is retried after 10 and 30 minutes, then the post is failed.
 */
export async function publishDuePosts(deps: SocialDeps): Promise<PublishRun> {
  const run: PublishRun = { published: 0, waiting: 0, retried: 0, failed: 0 };
  const now = deps.now();
  const due = await deps.store.due(now);
  if (!due.length) return run;
  const meta = await deps.meta();
  if (!meta) return run;
  const { siteUrl } = await deps.shop();
  const absolute = (u: string) =>
    /^https?:\/\//i.test(u) ? u : `${siteUrl}${u.startsWith('/') ? '' : '/'}${u}`;
  let quota: Awaited<ReturnType<MetaAdapter['instagramQuota']>> | null = null;

  for (const post of due) {
    if (!post.imageUrl) continue;
    try {
      if (post.platform === 'instagram') {
        quota ??= await meta.instagramQuota();
        if (publishDecision(quota) === 'wait') {
          if (post.waiting !== 'limit') await deps.store.update(post.id, { waiting: 'limit' });
          run.waiting++;
          continue;
        }
      }
      const payload = { imageUrl: absolute(post.imageUrl), caption: post.caption };
      const externalId =
        post.platform === 'facebook'
          ? await meta.publishFacebook(payload)
          : await meta.publishInstagram(payload);
      if (post.platform === 'instagram' && quota) quota = { ...quota, usage: quota.usage + 1 };
      await deps.store.update(post.id, {
        status: 'published',
        externalId,
        publishedAt: now,
        waiting: null,
        lastError: null,
      });
      run.published++;
    } catch (e) {
      const attempts = post.attempts + 1;
      const code = (e as { code?: string }).code ?? 'error';
      const next = afterFailure(attempts, now);
      await deps.store.update(post.id, {
        attempts,
        lastError: code,
        waiting: null,
        ...(next.status === 'failed'
          ? { status: 'failed' as const }
          : { scheduledAt: next.retryAt }),
      });
      run[next.status === 'failed' ? 'failed' : 'retried']++;
    }
  }
  return run;
}

/** Reads the results of the posts published in the last two weeks. Never throws: Meta may be down. */
export async function refreshPostMetrics(deps: SocialDeps): Promise<number> {
  const meta = await deps.meta();
  if (!meta) return 0;
  let n = 0;
  for (const post of await deps.store.recentlyPublished(deps.now())) {
    if (!post.externalId) continue;
    try {
      const metrics = await meta.metrics(post.platform, post.externalId);
      await deps.store.update(post.id, { metrics, metricsAt: deps.now() });
      n++;
    } catch {
      // the next run tries again
    }
  }
  return n;
}

// ---- live ------------------------------------------------------------------------------------------------------

const DAY = 86_400_000;
type Row = Prisma.SocialPostGetPayload<Record<string, never>>;
const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function toRow(r: Row): PostRow {
  return {
    id: r.id,
    campaignId: r.campaignId,
    platform: r.platform as Platform,
    locale: r.locale,
    status: r.status as PostStatus,
    sku: r.sku,
    caption: r.caption,
    imageUrl: r.imageUrl,
    aiGenerated: r.aiGenerated,
    aiJobId: r.aiJobId,
    issues: strings(r.issues),
    approvedBy: r.approvedBy,
    approvedAt: r.approvedAt,
    scheduledAt: r.scheduledAt,
    publishedAt: r.publishedAt,
    externalId: r.externalId,
    attempts: r.attempts,
    lastError: r.lastError,
    waiting: r.waiting,
    metrics: parseMetrics(r.metrics),
    metricsAt: r.metricsAt,
  };
}

export const prismaPostStore: PostStore = {
  async create(p) {
    return toRow(
      await prisma.socialPost.create({
        data: { ...p, issues: p.issues as unknown as Prisma.InputJsonValue },
      }),
    );
  },
  async get(id) {
    const r = await prisma.socialPost.findUnique({ where: { id } });
    return r ? toRow(r) : null;
  },
  async update(id, patch) {
    const { issues, metrics, ...rest } = patch;
    await prisma.socialPost.update({
      where: { id },
      data: {
        ...rest,
        ...(issues ? { issues: issues as unknown as Prisma.InputJsonValue } : {}),
        ...(metrics ? { metrics: metrics as unknown as Prisma.InputJsonValue } : {}),
      },
    });
  },
  async due(now) {
    const rows = await prisma.socialPost.findMany({
      where: { status: 'scheduled', scheduledAt: { lte: now } },
      orderBy: { scheduledAt: 'asc' },
      take: 20,
    });
    return rows.map(toRow);
  },
  async recentlyPublished(now) {
    const rows = await prisma.socialPost.findMany({
      where: { status: 'published', publishedAt: { gte: new Date(now.getTime() - 14 * DAY) } },
      take: 100,
    });
    return rows.map(toRow);
  },
};

const imageColors: ImageColors = {
  bg: tokens.color.surface.value,
  frame: tokens.color.text.value,
  text: tokens.color.text.value,
  muted: tokens.color['text-muted'].value,
  accent: tokens.color['accent-clay-text'].value,
};

async function photoBytes(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith('/files/')) {
      const file = resolveUpload(url.slice('/files/'.length).split('/'));
      return file ? await readUpload(file) : null;
    }
    if (/^\/[A-Za-z0-9._/-]+$/.test(url) && !url.includes('..'))
      return await readFile(path.join(process.cwd(), 'public', url));
  } catch {
    return null;
  }
  return null;
}

/** The post image: the real product photo inside a frame, with the brand and the real price (see `overlaySvg`). */
// TODO(owner-decision): the image carries the brand name as text; a logo file would replace it once the owner supplies one.
export async function composePostImage(
  photo: Buffer,
  brand: string,
  locale: VoiceLocale,
  label: SaleLabel,
): Promise<Buffer> {
  const resized = await sharp(photo, { density: 144 })
    .resize(PHOTO_BOX.width, PHOTO_BOX.height, { fit: 'contain', background: imageColors.bg })
    .png()
    .toBuffer();
  return sharp({
    create: { width: IMAGE_SIZE, height: IMAGE_SIZE, channels: 3, background: imageColors.bg },
  })
    .composite([
      { input: resized, left: PHOTO_BOX.left, top: PHOTO_BOX.top },
      {
        input: Buffer.from(overlaySvg({ locale, brand, label, colors: imageColors })),
        left: 0,
        top: 0,
      },
    ])
    .jpeg({ quality: 88 })
    .toBuffer();
}

export async function liveSocialDeps(): Promise<SocialDeps> {
  return {
    now: () => new Date(),
    store: prismaPostStore,
    product: async (sku, locale) => {
      const p = await prisma.product.findFirst({
        where: { sku, status: 'ACTIVE' },
        include: {
          translations: true,
          images: { orderBy: { position: 'asc' }, take: 1 },
          priceHistory: { orderBy: { effectiveFrom: 'asc' } },
        },
      });
      if (!p) return null;
      const t =
        p.translations.find((x) => x.locale === locale) ??
        p.translations.find((x) => x.locale === 'ro');
      if (!t) return null;
      const history: PricePoint[] = p.priceHistory.map((h) => ({
        priceBani: h.priceBani,
        effectiveFrom: h.effectiveFrom,
      }));
      // the price in force is the product's own price: keep the history consistent with it
      if (history.at(-1)?.priceBani !== p.priceBani)
        history.push({
          priceBani: p.priceBani,
          effectiveFrom: history.length ? p.updatedAt : new Date(0),
        });
      return {
        sku,
        name: t.name,
        description: (t.descriptionShort ?? '').slice(0, 400),
        priceHistory: history,
        hasPhoto: p.images.length > 0,
      };
    },
    campaign: async (id) => {
      const c = await prisma.campaign.findUnique({ where: { id } });
      if (!c) return null;
      return {
        id: c.id,
        name: c.name,
        goal: c.goal,
        platforms: [
          ...(c.channels.includes('social_fb') ? (['facebook'] as const) : []),
          ...(c.channels.includes('social_ig') ? (['instagram'] as const) : []),
        ],
      };
    },
    renderImage: async (sku, locale, label) => {
      const p = await prisma.product.findFirst({
        where: { sku },
        include: { images: { orderBy: { position: 'asc' }, take: 1 } },
      });
      const url = p?.images[0]?.url;
      const photo = url ? await photoBytes(url) : null;
      if (!photo) return null;
      const bytes = await composePostImage(photo, (await getStoreInfo()).brandName, locale, label);
      return saveImage('social', bytes, 'jpg');
    },
    shop: async () => ({ siteUrl: (await getStoreInfo()).siteUrl }),
    meta: getMeta,
    ai: await liveDeps(),
    promptContext: (locale) => loadPromptContext(socialPostV1, locale, { learningsArea: 'social' }),
  };
}
