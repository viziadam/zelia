/**
 * Facebook and Instagram posts (S9.4): the state machine, caption limits, the price label (percent and "lowest
 * price" only by the Omnibus rule), the image template as SVG, the publishing-limit decision, retries and metrics.
 * Pure; the Graph API and the image composition live in `src/server`.
 */
import { escapeHtml } from '@/domain/email-layout';
import { formatMoney } from '@/domain/money';
import { lowestPriorPrice, type PricePoint } from '@/domain/omnibus';

export const PLATFORMS = ['facebook', 'instagram'] as const;
export type Platform = (typeof PLATFORMS)[number];
export const isPlatform = (v: unknown): v is Platform => PLATFORMS.includes(v as Platform);

export const POST_STATUSES = ['draft', 'scheduled', 'published', 'failed'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

const NEXT: Record<PostStatus, readonly PostStatus[]> = {
  draft: ['scheduled'],
  scheduled: ['published', 'failed', 'draft'],
  published: [],
  failed: ['draft'],
};
export const canMovePost = (from: PostStatus, to: PostStatus): boolean => NEXT[from].includes(to);
/** A scheduled or published post is what the owner approved: only a draft is edited. */
export const isPostEditable = (s: PostStatus): boolean => s === 'draft';

// ---- caption --------------------------------------------------------------------------------------------------

export const CAPTION_LIMITS: Record<Platform, number> = { instagram: 2200, facebook: 2000 };
export const MAX_HASHTAGS = 30;

export const hashtagsIn = (text: string): string[] => text.match(/#[\p{L}\p{N}_]+/gu) ?? [];

/** Field error codes (`settings.fieldError.*`). */
export function validateCaption(platform: Platform, caption: string): string | null {
  const text = caption.trim();
  if (!text) return 'required';
  if ([...text].length > CAPTION_LIMITS[platform]) return 'too_long';
  if (platform === 'instagram' && hashtagsIn(text).length > MAX_HASHTAGS) return 'too_many';
  return null;
}

/** The AI's hashtags as one trailing line: unique, `#word` only, at most `max`. */
export function hashtagLine(tags: readonly string[], max = 8): string {
  const seen = new Set<string>();
  for (const raw of tags) {
    const word = raw.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '');
    if (word) seen.add(`#${word}`);
    if (seen.size >= max) break;
  }
  return [...seen].join(' ');
}

// ---- the price on the image -----------------------------------------------------------------------------------

export type SaleLabel = {
  priceBani: number;
  /** The lowest price of the 30 days before the current price, only when the current one is lower. */
  referenceBani: number | null;
  /** Whole percent, rounded down so the image never overstates the saving; null without a reference. */
  percent: number | null;
};

/** Omnibus: a reduction is shown only against the lowest price of the last 30 days. */
export function saleLabel(history: readonly PricePoint[], now: Date): SaleLabel | null {
  const current = [...history]
    .filter((p) => p.effectiveFrom.getTime() <= now.getTime())
    .sort((a, b) => a.effectiveFrom.getTime() - b.effectiveFrom.getTime())
    .at(-1);
  if (!current) return null;
  const ref = lowestPriorPrice(history, now);
  if (ref !== null && ref > current.priceBani) {
    return {
      priceBani: current.priceBani,
      referenceBani: ref,
      percent: Math.floor(((ref - current.priceBani) / ref) * 100),
    };
  }
  return { priceBani: current.priceBani, referenceBani: null, percent: null };
}

const REFERENCE_TEXT: Record<'ro' | 'hu' | 'en', string> = {
  ro: 'Cel mai mic preț din ultimele 30 de zile: {price}',
  hu: 'Az elmúlt 30 nap legalacsonyabb ára: {price}',
  en: 'Lowest price of the last 30 days: {price}',
};

export type ImageColors = {
  bg: string;
  frame: string;
  text: string;
  muted: string;
  accent: string;
};

export const IMAGE_SIZE = 1080;
/** Where the product photo goes (the server composites it under the SVG). */
export const PHOTO_BOX = { left: 90, top: 90, width: 900, height: 700 } as const;

/**
 * The frame and the text band of the post image as SVG (1080 × 1080): the brand, the real price and, only when the
 * Omnibus rule allows it, the percent with the lowest price of the last 30 days. The photo is not part of it.
 */
export function overlaySvg(a: {
  locale: 'ro' | 'hu' | 'en';
  brand: string;
  label: SaleLabel;
  colors: ImageColors;
}): string {
  const c = a.colors;
  const size = IMAGE_SIZE;
  const price = formatMoney(a.label.priceBani, a.locale);
  const { left, top, width, height } = PHOTO_BOX;
  const ref =
    a.label.referenceBani !== null
      ? REFERENCE_TEXT[a.locale].replace('{price}', formatMoney(a.label.referenceBani, a.locale))
      : null;
  const text = (
    x: number,
    y: number,
    size: number,
    fill: string,
    body: string,
    anchor = 'start',
    weight = 400,
  ) =>
    `<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${escapeHtml(body)}</text>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect x="${left - 12}" y="${top - 12}" width="${width + 24}" height="${height + 24}" fill="none" stroke="${c.frame}" stroke-width="3"/>` +
    text(left, 880, 44, c.text, a.brand, 'start', 600) +
    text(left + width, 880, 64, c.text, price, 'end', 700) +
    (a.label.percent !== null
      ? `<rect x="${left + width - 150}" y="${top + 24}" width="150" height="70" fill="${c.accent}"/>` +
        text(left + width - 75, top + 74, 44, c.bg, `-${a.label.percent}%`, 'middle', 700)
      : '') +
    (ref ? text(left, 960, 28, c.muted, ref) : '') +
    `</svg>`
  );
}

// ---- publishing -----------------------------------------------------------------------------------------------

/** The account's API publishing limit (Instagram `content_publishing_limit`). */
export type PublishQuota = { usage: number; total: number };

/** `wait`: the limit is used up, the post stays due and goes out when the 24-hour window frees a slot. */
export const publishDecision = (q: PublishQuota): 'go' | 'wait' =>
  q.usage < q.total ? 'go' : 'wait';

export const MAX_ATTEMPTS = 3;
const RETRY_MINUTES = [10, 30];

/** After a failed attempt: when to try again, or give up. */
export function afterFailure(
  attempts: number,
  now: Date,
): { status: 'scheduled'; retryAt: Date } | { status: 'failed' } {
  if (attempts >= MAX_ATTEMPTS) return { status: 'failed' };
  const minutes = RETRY_MINUTES[Math.min(attempts, RETRY_MINUTES.length) - 1] ?? 30;
  return { status: 'scheduled', retryAt: new Date(now.getTime() + minutes * 60_000) };
}

// ---- results --------------------------------------------------------------------------------------------------

export type PostMetrics = { reach: number; likes: number; comments: number; shares: number };
export const EMPTY_METRICS: PostMetrics = { reach: 0, likes: 0, comments: 0, shares: 0 };

const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

export function parseMetrics(raw: unknown): PostMetrics {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    reach: count(o.reach),
    likes: count(o.likes),
    comments: count(o.comments),
    shares: count(o.shares),
  };
}
