import { Prisma } from '@/generated/prisma/client';
import {
  canModerate,
  isReviewRequestDue,
  publicAuthorName,
  ratingSummary,
  reviewConfigFrom,
  REQUEST_MAX_AGE_DAYS,
  REVIEW_SETTING_KEYS,
  validateReview,
  type RatingSummary,
  type ReviewConfig,
  type ReviewErrors,
  type ReviewInput,
  type ReviewStatus,
} from '@/domain/review';
import type { AppLocale } from '@/i18n/routing';
import { staticPath } from '@/i18n/static-path';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { absoluteUrl } from '@/server/email/send-account-email';
import { sendReviewRequestEmail } from '@/server/email/send-review-email';
import { grantReviewBonus } from '@/server/loyalty';
import { signToken, verifyToken } from '@/server/signed-token';

type Db = Pick<typeof prisma, 'setting'>;

export async function loadReviewConfig(db: Db = prisma): Promise<ReviewConfig> {
  const rows = await db.setting.findMany({
    where: { key: { in: Object.values(REVIEW_SETTING_KEYS) }, encrypted: false },
  });
  return reviewConfigFrom(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

/** Only these orders count as a verified purchase: the goods have arrived. */
const REVIEWABLE = ['DELIVERED', 'CLOSED'] as const;

/** The signed link for writing a review of one purchased line (e-mail and account page). */
export const reviewToken = (orderItemId: string): string => signToken('review', orderItemId);

// ───────────── Writing ─────────────

export type ReviewTarget =
  | {
      ok: true;
      orderItemId: string;
      name: string;
      variantLabel: string | null;
      imageUrl: string | null;
      /** Pre-filled author name from the delivery address. */
      authorName: string;
    }
  | { ok: false; code: 'invalid_token' | 'not_delivered' | 'already_reviewed' | 'no_product' };

async function targetFor(token: unknown): Promise<ReviewTarget> {
  const id = verifyToken('review', token);
  if (!id) return { ok: false, code: 'invalid_token' };
  const item = await prisma.orderItem.findUnique({
    where: { id },
    include: { order: true, reviews: { select: { id: true } } },
  });
  if (!item) return { ok: false, code: 'invalid_token' };
  if (!item.productId) return { ok: false, code: 'no_product' };
  if (!(REVIEWABLE as readonly string[]).includes(item.order.status))
    return { ok: false, code: 'not_delivered' };
  if (item.reviews.length) return { ok: false, code: 'already_reviewed' };
  return {
    ok: true,
    orderItemId: item.id,
    name: item.name,
    variantLabel: item.variantLabel,
    imageUrl: item.imageUrl,
    authorName: `${item.order.shipFirstName} ${item.order.shipLastName}`.trim(),
  };
}

export const loadReviewTarget = (token: unknown): Promise<ReviewTarget> => targetFor(token);

export type SubmitReviewResult =
  | { ok: true }
  | {
      ok: false;
      code: 'invalid_token' | 'not_delivered' | 'already_reviewed' | 'no_product' | 'validation';
      errors?: ReviewErrors;
    };

/** A review needs a purchase: the signed token names a delivered order line, and each line takes one review. */
export async function submitReview(args: {
  token: unknown;
  input: ReviewInput;
  locale: AppLocale;
}): Promise<SubmitReviewResult> {
  const target = await targetFor(args.token);
  if (!target.ok) return { ok: false, code: target.code };
  const v = validateReview(args.input);
  if (!v.data) return { ok: false, code: 'validation', errors: v.errors };
  const item = await prisma.orderItem.findUniqueOrThrow({
    where: { id: target.orderItemId },
    include: { order: { select: { customerId: true } } },
  });
  try {
    await prisma.review.create({
      data: {
        productId: item.productId!,
        customerId: item.order.customerId,
        orderItemId: item.id,
        rating: v.data.rating,
        title: v.data.title,
        body: v.data.body,
        authorName: v.data.authorName,
        locale: args.locale,
        status: 'PENDING',
      },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
      return { ok: false, code: 'already_reviewed' };
    throw e;
  }
  return { ok: true };
}

/** For the order page: which lines of a delivered order can still be reviewed, with their links. */
export async function reviewLinksForOrder(
  orderId: string,
): Promise<Map<string, { token: string } | 'done'>> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      items: { select: { id: true, productId: true, reviews: { select: { id: true } } } },
    },
  });
  const out = new Map<string, { token: string } | 'done'>();
  if (!order || !(REVIEWABLE as readonly string[]).includes(order.status)) return out;
  for (const i of order.items) {
    if (!i.productId) continue;
    out.set(i.id, i.reviews.length ? 'done' : { token: reviewToken(i.id) });
  }
  return out;
}

// ───────────── Reading ─────────────

export type PublicReview = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  author: string;
  createdAt: Date;
  reply: string | null;
};

/** Colour and size variants are one product model for the shopper: they share their reviews. */
async function modelProductIds(productId: string): Promise<string[]> {
  const p = await prisma.product.findUnique({
    where: { id: productId },
    select: { variantGroupId: true },
  });
  if (!p?.variantGroupId) return [productId];
  const siblings = await prisma.product.findMany({
    where: { variantGroupId: p.variantGroupId },
    select: { id: true },
  });
  return siblings.map((x) => x.id);
}

export async function loadProductReviews(
  productId: string,
  limit = 20,
): Promise<{ summary: RatingSummary; reviews: PublicReview[] }> {
  const rows = await prisma.review.findMany({
    where: { productId: { in: await modelProductIds(productId) }, status: 'APPROVED' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      rating: true,
      title: true,
      body: true,
      authorName: true,
      createdAt: true,
      reply: true,
    },
  });
  return {
    summary: ratingSummary(rows.map((r) => r.rating)),
    reviews: rows.slice(0, limit).map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      author: publicAuthorName(r.authorName),
      createdAt: r.createdAt,
      reply: r.reply,
    })),
  };
}

/**
 * Average and count of approved reviews for product cards, over the whole variant group of each
 * product. Products without reviews are absent from the map.
 */
export async function loadCardRatings(
  productIds: string[],
): Promise<Map<string, { average: number; count: number }>> {
  const out = new Map<string, { average: number; count: number }>();
  if (!productIds.length) return out;
  const own = await prisma.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, variantGroupId: true },
  });
  const groupIds = [...new Set(own.flatMap((p) => (p.variantGroupId ? [p.variantGroupId] : [])))];
  const members = groupIds.length
    ? await prisma.product.findMany({
        where: { variantGroupId: { in: groupIds } },
        select: { id: true, variantGroupId: true },
      })
    : [];
  const keyOf = new Map<string, string>(); // product id -> its group key
  for (const p of [...own, ...members]) keyOf.set(p.id, p.variantGroupId ?? p.id);
  const agg = await prisma.review.groupBy({
    by: ['productId'],
    where: { status: 'APPROVED', productId: { in: [...keyOf.keys()] } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const sums = new Map<string, { total: number; count: number }>();
  for (const a of agg) {
    if (a._avg.rating == null) continue;
    const key = keyOf.get(a.productId)!;
    const s = sums.get(key) ?? { total: 0, count: 0 };
    s.total += a._avg.rating * a._count._all;
    s.count += a._count._all;
    sums.set(key, s);
  }
  for (const p of own) {
    const s = sums.get(p.variantGroupId ?? p.id);
    if (s) out.set(p.id, { average: Math.round((s.total / s.count) * 10) / 10, count: s.count });
  }
  return out;
}

// ───────────── Moderation ─────────────

export type AdminReviewRow = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  authorName: string;
  status: ReviewStatus;
  reply: string | null;
  createdAt: Date;
  locale: string;
  productName: string;
  productSku: string;
  verified: boolean;
};

export async function listReviews(
  status: ReviewStatus | null,
  limit = 100,
): Promise<{ rows: AdminReviewRow[]; counts: Record<ReviewStatus, number> }> {
  const [rows, grouped] = await Promise.all([
    prisma.review.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: {
        product: {
          select: { sku: true, translations: { where: { locale: 'ro' }, select: { name: true } } },
        },
      },
    }),
    prisma.review.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const counts: Record<ReviewStatus, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;
  return {
    counts,
    rows: rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      title: r.title,
      body: r.body,
      authorName: r.authorName,
      status: r.status,
      reply: r.reply,
      createdAt: r.createdAt,
      locale: r.locale,
      productName: r.product.translations[0]?.name ?? r.product.sku,
      productSku: r.product.sku,
      verified: r.orderItemId != null,
    })),
  };
}

export type ModerateResult =
  { ok: true; bonus: number } | { ok: false; code: 'not_found' | 'no_change' };

/** Approve or reject (and change a decision later). The loyalty bonus is granted once, on the first approval. */
export async function moderateReview(
  adminId: string,
  id: string,
  to: ReviewStatus,
  now = new Date(),
): Promise<ModerateResult> {
  const review = await prisma.review.findUnique({ where: { id } });
  if (!review) return { ok: false, code: 'not_found' };
  if (!canModerate(review.status, to)) return { ok: false, code: 'no_change' };
  const cfg = await loadReviewConfig();
  const bonus = await prisma.$transaction(async (tx) => {
    await tx.review.update({ where: { id }, data: { status: to } });
    if (to !== 'APPROVED' || !review.customerId || cfg.bonusPoints <= 0) return 0;
    // compare-and-set: two moderators approving at once grant the bonus once
    const claimed = await tx.review.updateMany({
      where: { id, rewardedAt: null },
      data: { rewardedAt: now },
    });
    if (claimed.count !== 1) return 0;
    const granted = await grantReviewBonus(tx, review.customerId, cfg.bonusPoints, now);
    if (granted === 0) await tx.review.update({ where: { id }, data: { rewardedAt: null } });
    return granted;
  });
  await writeAudit({
    adminUserId: adminId,
    action: to === 'APPROVED' ? 'review.approve' : 'review.reject',
    entityType: 'Review',
    entityId: id,
    before: { status: review.status },
    after: { status: to, bonus },
  });
  return { ok: true, bonus };
}

export const MAX_REPLY_LENGTH = 1000;

export async function replyToReview(
  adminId: string,
  id: string,
  text: string,
): Promise<{ ok: true } | { ok: false; code: 'not_found' | 'too_long' }> {
  const reply = text.replace(/\r\n/g, '\n').trim();
  if (reply.length > MAX_REPLY_LENGTH) return { ok: false, code: 'too_long' };
  const before = await prisma.review.findUnique({ where: { id }, select: { reply: true } });
  if (!before) return { ok: false, code: 'not_found' };
  await prisma.review.update({ where: { id }, data: { reply: reply || null } });
  await writeAudit({
    adminUserId: adminId,
    action: 'review.reply',
    entityType: 'Review',
    entityId: id,
    before: { reply: before.reply },
    after: { reply: reply || null },
  });
  return { ok: true };
}

export async function saveReviewSettings(adminId: string, cfg: ReviewConfig): Promise<void> {
  const before = await loadReviewConfig();
  const entries: [string, number][] = [
    [REVIEW_SETTING_KEYS.requestDelayDays, cfg.requestDelayDays],
    [REVIEW_SETTING_KEYS.bonusPoints, cfg.bonusPoints],
  ];
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } }),
    ),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'review.settings',
    entityType: 'Setting',
    before,
    after: cfg,
  });
}

// ───────────── Review request after delivery ─────────────

const DAY = 24 * 3600_000;
const PASS_LIMIT = 100;

/**
 * Asks customers to review what they received, once per order, `requestDelayDays` after the
 * delivery. The claim is a compare-and-set on `reviewRequestSentAt`, so two workers never send it
 * twice; a failed send releases the claim for the next pass.
 */
export async function runReviewRequestPass(now = new Date()): Promise<{ sent: number }> {
  const cfg = await loadReviewConfig();
  if (cfg.requestDelayDays <= 0) return { sent: 0 };
  const orders = await prisma.order.findMany({
    where: {
      status: { in: [...REVIEWABLE] },
      reviewRequestSentAt: null,
      deliveredAt: {
        gte: new Date(now.getTime() - REQUEST_MAX_AGE_DAYS * DAY),
        lte: new Date(now.getTime() - cfg.requestDelayDays * DAY),
      },
    },
    orderBy: { deliveredAt: 'asc' },
    take: PASS_LIMIT,
    include: {
      items: {
        orderBy: { id: 'asc' },
        select: { id: true, name: true, productId: true, reviews: { select: { id: true } } },
      },
    },
  });
  let sent = 0;
  for (const order of orders) {
    if (
      !isReviewRequestDue({
        delayDays: cfg.requestDelayDays,
        now,
        deliveredAt: order.deliveredAt,
        requestedAt: order.reviewRequestSentAt,
      })
    )
      continue;
    const claimed = await prisma.order.updateMany({
      where: { id: order.id, reviewRequestSentAt: null },
      data: { reviewRequestSentAt: now },
    });
    if (claimed.count !== 1) continue;
    const locale = order.locale as AppLocale;
    const base = staticPath(locale, '/review');
    const links = await Promise.all(
      order.items
        .filter((i) => i.productId && !i.reviews.length)
        .map(async (i) => ({
          name: i.name,
          url: await absoluteUrl(`${base}?token=${encodeURIComponent(reviewToken(i.id))}`),
        })),
    );
    if (!links.length) continue; // nothing left to review: the order is settled
    const ok = await sendReviewRequestEmail({
      to: order.email,
      locale,
      firstName: order.shipFirstName,
      items: links,
    });
    if (ok) sent++;
    else
      await prisma.order.updateMany({
        where: { id: order.id, reviewRequestSentAt: now },
        data: { reviewRequestSentAt: null },
      });
  }
  return { sent };
}
