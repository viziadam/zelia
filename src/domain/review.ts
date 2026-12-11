/** Product reviews (SPEC 5.9): validation, rating summary, request timing, settings. Pure and framework-free. */

export type ReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export const REVIEW_SETTING_KEYS = {
  requestDelayDays: 'reviews.requestDelayDays',
  bonusPoints: 'reviews.bonusPoints',
} as const;

export type ReviewConfig = {
  /** Days after the delivery before the review request goes out; 0 switches the request off. */
  requestDelayDays: number;
  /** Loyalty points for an approved review of a signed-in customer; 0 = none. */
  bonusPoints: number;
};

// TODO(owner-decision): the review request goes out 7 days after delivery; the bonus for a review is 0 points until chosen.
export const DEFAULT_REVIEW_CONFIG: ReviewConfig = { requestDelayDays: 7, bonusPoints: 0 };

export const MAX_REQUEST_DELAY_DAYS = 60;
export const MAX_BONUS_POINTS = 10_000;
/** A request is only sent for orders delivered at most this long ago. */
export const REQUEST_MAX_AGE_DAYS = 60;

const intIn = (v: unknown, min: number, max: number, fallback: number): number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;

export function reviewConfigFrom(raw: Record<string, unknown>): ReviewConfig {
  return {
    requestDelayDays: intIn(
      raw[REVIEW_SETTING_KEYS.requestDelayDays],
      0,
      MAX_REQUEST_DELAY_DAYS,
      DEFAULT_REVIEW_CONFIG.requestDelayDays,
    ),
    bonusPoints: intIn(
      raw[REVIEW_SETTING_KEYS.bonusPoints],
      0,
      MAX_BONUS_POINTS,
      DEFAULT_REVIEW_CONFIG.bonusPoints,
    ),
  };
}

export function validateReviewSettings(raw: { requestDelayDays: string; bonusPoints: string }): {
  errors: Record<string, string>;
  data: ReviewConfig | null;
} {
  const errors: Record<string, string> = {};
  const read = (v: string, max: number, key: string): number => {
    const s = v.trim();
    if (!/^\d{1,5}$/.test(s)) {
      errors[key] = 'invalid';
      return 0;
    }
    const n = Number(s);
    if (n > max) errors[key] = 'out_of_range';
    return n;
  };
  const requestDelayDays = read(raw.requestDelayDays, MAX_REQUEST_DELAY_DAYS, 'requestDelayDays');
  const bonusPoints = read(raw.bonusPoints, MAX_BONUS_POINTS, 'bonusPoints');
  return Object.keys(errors).length
    ? { errors, data: null }
    : { errors, data: { requestDelayDays, bonusPoints } };
}

// ───────────── Writing a review ─────────────

export type ReviewInput = { rating: unknown; title: string; body: string; authorName: string };
export type ReviewData = { rating: number; title: string | null; body: string; authorName: string };
export type ReviewErrors = Partial<
  Record<keyof ReviewInput, 'required' | 'invalid' | 'too_short' | 'too_long'>
>;

export const REVIEW_LIMITS = { title: 80, bodyMin: 10, body: 2000, nameMin: 2, name: 40 } as const;

const clean = (s: unknown): string => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '');

export function validateReview(input: ReviewInput): {
  errors: ReviewErrors;
  data: ReviewData | null;
} {
  const errors: ReviewErrors = {};
  const rating = typeof input.rating === 'number' ? input.rating : Number(input.rating);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) errors.rating = 'invalid';
  const title = clean(input.title);
  if (title.length > REVIEW_LIMITS.title) errors.title = 'too_long';
  // the body keeps its line breaks, only the ends are trimmed
  const body = typeof input.body === 'string' ? input.body.replace(/\r\n/g, '\n').trim() : '';
  if (!body) errors.body = 'required';
  else if (body.length < REVIEW_LIMITS.bodyMin) errors.body = 'too_short';
  else if (body.length > REVIEW_LIMITS.body) errors.body = 'too_long';
  const authorName = clean(input.authorName);
  if (!authorName) errors.authorName = 'required';
  else if (authorName.length < REVIEW_LIMITS.nameMin) errors.authorName = 'too_short';
  else if (authorName.length > REVIEW_LIMITS.name) errors.authorName = 'too_long';
  if (Object.keys(errors).length) return { errors, data: null };
  return { errors, data: { rating, title: title || null, body, authorName } };
}

/** "Lia Pop" -> "Lia P.": the shop shows a first name and an initial, never the full name of a customer. */
export function publicAuthorName(name: string): string {
  const parts = clean(name).split(' ').filter(Boolean);
  if (parts.length < 2) return parts[0] ?? '';
  const last = parts[parts.length - 1]!;
  return `${parts.slice(0, -1).join(' ')} ${[...last][0]!.toUpperCase()}.`;
}

// ───────────── Ratings ─────────────

export type RatingSummary = {
  count: number;
  /** Mean rating rounded to one decimal; 0 when there are no reviews. */
  average: number;
  /** Number of reviews per star, index 0 = 1 star … index 4 = 5 stars. */
  distribution: [number, number, number, number, number];
};

export function ratingSummary(ratings: readonly number[]): RatingSummary {
  const distribution: RatingSummary['distribution'] = [0, 0, 0, 0, 0];
  let sum = 0;
  let count = 0;
  for (const r of ratings) {
    if (!Number.isInteger(r) || r < 1 || r > 5) continue;
    distribution[r - 1]!++;
    sum += r;
    count++;
  }
  return { count, average: count ? Math.round((sum / count) * 10) / 10 : 0, distribution };
}

// ───────────── Request timing ─────────────

const DAY = 24 * 3600_000;

/** Delivered `delayDays` ago (but not longer than 60 days ago) and not asked yet. */
export function isReviewRequestDue(a: {
  delayDays: number;
  now: Date;
  deliveredAt: Date | null;
  requestedAt: Date | null;
}): boolean {
  if (a.delayDays <= 0 || !a.deliveredAt || a.requestedAt) return false;
  const since = a.now.getTime() - a.deliveredAt.getTime();
  return since >= a.delayDays * DAY && since <= REQUEST_MAX_AGE_DAYS * DAY;
}

/** Moderation: pending reviews are decided; a decision can be reversed (approved <-> rejected). */
export function canModerate(from: ReviewStatus, to: ReviewStatus): boolean {
  return from !== to && to !== 'PENDING';
}
