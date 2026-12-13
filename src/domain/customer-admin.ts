/** Admin customer module (SPEC 5.6): spend, tags and the list filters. Pure. */

/** Orders that count towards what a customer has spent: placed and not cancelled or still unpaid. */
const SPEND_STATUSES: ReadonlySet<string> = new Set([
  'CONFIRMED',
  'FORWARDED',
  'SUPPLIER_CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CLOSED',
  'RETURN_IN_PROGRESS',
  'REFUNDED',
]);

export type SpendOrder = { status: string; totalBani: number; refundedBani: number };

export function customerSpend(orders: readonly SpendOrder[]): {
  orders: number;
  spentBani: number;
  countedOrders: number;
} {
  const counted = orders.filter((o) => SPEND_STATUSES.has(o.status));
  return {
    orders: orders.length,
    countedOrders: counted.length,
    spentBani: counted.reduce((s, o) => s + Math.max(0, o.totalBani - o.refundedBani), 0),
  };
}

export const TAG_MAX_COUNT = 10;
export const TAG_MAX_LENGTH = 30;

export type TagsCheck = { ok: true; tags: string[] } | { ok: false; code: 'too_many' | 'too_long' };

/** "vip, ajándék" → ["vip", "ajándék"]: trimmed, lower-case, no duplicates, no empty ones. */
export function parseTags(raw: string): TagsCheck {
  const tags: string[] = [];
  for (const part of raw.split(/[,\n;]/)) {
    const tag = part.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!tag) continue;
    if ([...tag].length > TAG_MAX_LENGTH) return { ok: false, code: 'too_long' };
    if (!tags.includes(tag)) tags.push(tag);
  }
  if (tags.length > TAG_MAX_COUNT) return { ok: false, code: 'too_many' };
  return { ok: true, tags };
}

export const CUSTOMER_PAGE_SIZE = 25;
export const NEWSLETTER_FILTERS = ['subscribed', 'not_subscribed'] as const;
export type NewsletterFilter = (typeof NEWSLETTER_FILTERS)[number];

export type CustomerFilters = {
  q: string;
  newsletter: NewsletterFilter | null;
  tag: string;
  /** "deletion": accounts that asked to be deleted. */
  view: 'all' | 'deletion';
  page: number;
};

export function parseCustomerFilters(
  sp: Record<string, string | string[] | undefined>,
): CustomerFilters {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? '';
  const page = Number.parseInt(one('page'), 10);
  return {
    q: one('q').trim().slice(0, 100),
    newsletter: NEWSLETTER_FILTERS.find((f) => f === one('newsletter')) ?? null,
    tag: one('tag').trim().toLowerCase().slice(0, TAG_MAX_LENGTH),
    view: one('view') === 'deletion' ? 'deletion' : 'all',
    page: Number.isInteger(page) && page > 0 ? Math.min(page, 10_000) : 1,
  };
}
