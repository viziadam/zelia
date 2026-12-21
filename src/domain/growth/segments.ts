/**
 * Segments for marketing e-mail (S9.2, SPEC-GROWTH ch. 1): rules over aggregated contact facts, and the consent
 * filter that decides who may be written to at all. The filter is part of every segment and cannot be switched
 * off: an unsubscribed or anonymised contact is never eligible, and a contact without a confirmed sign-up is only
 * eligible under the existing-customer exception of Legea 506/2004 art. 12(2). Pure; contacts carry statistics,
 * never names.
 */

export type ContactLocale = 'ro' | 'hu' | 'en';
export type SubscriberState = 'ACTIVE' | 'PENDING' | 'UNSUBSCRIBED';

export type Contact = {
  locale: ContactLocale;
  /** The newsletter sign-up of this address, if any. ACTIVE = double opt-in confirmed. */
  subscriber: SubscriberState | null;
  anonymized: boolean;
  orders: {
    count: number;
    totalBani: number;
    firstAt: Date | null;
    lastAt: Date | null;
    categoryIds: readonly string[];
  };
  /** When the contact's cart was last touched while it still had items. */
  abandonedCartAt: Date | null;
};

const DAY = 86_400_000;
const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / DAY);

// ---- consent ------------------------------------------------------------------------------------------------

export type SoftOptIn = {
  /** The existing-customer exception is off until the owner has had it confirmed (TODO(owner-decision): legal confirmation of the Legea 506/2004 art. 12(2) conditions and the 24-month window). */
  enabled: boolean;
  /** A purchase older than this no longer counts. */
  maxMonths: number;
};
export const DEFAULT_SOFT_OPT_IN: SoftOptIn = { enabled: false, maxMonths: 24 };

export type ConsentContext = {
  now: Date;
  softOptIn: SoftOptIn;
  /** The mail is about products similar to what the customer bought (a condition of the exception). */
  similarProductsOnly: boolean;
};

export type ConsentBasis = 'opt_in' | 'soft_opt_in';
export type Refusal = 'anonymized' | 'unsubscribed' | 'no_consent';

/** Why a contact may be written to, or why not. */
export function consentCheck(
  c: Contact,
  ctx: ConsentContext,
): { ok: true; basis: ConsentBasis } | { ok: false; reason: Refusal } {
  if (c.anonymized) return { ok: false, reason: 'anonymized' };
  if (c.subscriber === 'UNSUBSCRIBED') return { ok: false, reason: 'unsubscribed' };
  if (c.subscriber === 'ACTIVE') return { ok: true, basis: 'opt_in' };
  // No confirmed sign-up. A pending one (never confirmed) is no consent either way.
  if (c.subscriber === 'PENDING') return { ok: false, reason: 'no_consent' };
  const { softOptIn, now } = ctx;
  if (!softOptIn.enabled || !ctx.similarProductsOnly) return { ok: false, reason: 'no_consent' };
  if (c.orders.count === 0 || !c.orders.lastAt) return { ok: false, reason: 'no_consent' };
  const limit = new Date(now);
  limit.setUTCMonth(limit.getUTCMonth() - softOptIn.maxMonths);
  if (c.orders.lastAt < limit) return { ok: false, reason: 'no_consent' };
  return { ok: true, basis: 'soft_opt_in' };
}

// ---- rules --------------------------------------------------------------------------------------------------

export const RFM_GROUPS = ['new', 'champions', 'loyal', 'at_risk', 'one_time', 'lost'] as const;
export type RfmGroup = (typeof RFM_GROUPS)[number];
export const SEGMENT_SOURCES = ['all', 'subscribers', 'customers', 'abandoned_cart'] as const;
export type SegmentSource = (typeof SEGMENT_SOURCES)[number];

export type SegmentDefinition = {
  source: SegmentSource;
  /** Empty = every language. */
  locales: ContactLocale[];
  /** Bought from any of these categories; empty = no condition. */
  categoryIds: string[];
  /** The last order was within / longer ago than this many days. */
  lastOrderWithinDays: number | null;
  lastOrderOlderThanDays: number | null;
  minOrders: number | null;
  /** Bani. */
  minTotalBani: number | null;
  rfm: RfmGroup | null;
};

export const EMPTY_DEFINITION: SegmentDefinition = {
  source: 'all',
  locales: [],
  categoryIds: [],
  lastOrderWithinDays: null,
  lastOrderOlderThanDays: null,
  minOrders: null,
  minTotalBani: null,
  rfm: null,
};

/** Recency / frequency groups of a buyer; null without an order. */
export function rfmGroup(c: Contact, now: Date): RfmGroup | null {
  if (c.orders.count === 0 || !c.orders.lastAt) return null;
  const recency = daysBetween(c.orders.lastAt, now);
  if (recency > 365) return 'lost';
  if (c.orders.count >= 3 && recency <= 90) return 'champions';
  if (c.orders.count >= 2 && recency <= 180) return 'loyal';
  if (c.orders.count >= 2) return 'at_risk';
  return recency <= 30 ? 'new' : 'one_time';
}

const ABANDONED_WINDOW_DAYS = 7;

/** Whether the rules (not the consent) select the contact. */
export function matchesRules(c: Contact, d: SegmentDefinition, now: Date): boolean {
  switch (d.source) {
    case 'subscribers':
      if (c.subscriber !== 'ACTIVE') return false;
      break;
    case 'customers':
      if (c.orders.count === 0) return false;
      break;
    case 'abandoned_cart':
      if (!c.abandonedCartAt || daysBetween(c.abandonedCartAt, now) > ABANDONED_WINDOW_DAYS)
        return false;
      break;
    case 'all':
      break;
  }
  if (d.locales.length && !d.locales.includes(c.locale)) return false;
  if (d.categoryIds.length && !d.categoryIds.some((id) => c.orders.categoryIds.includes(id)))
    return false;
  if (d.lastOrderWithinDays !== null) {
    if (!c.orders.lastAt || daysBetween(c.orders.lastAt, now) > d.lastOrderWithinDays) return false;
  }
  if (d.lastOrderOlderThanDays !== null) {
    if (!c.orders.lastAt || daysBetween(c.orders.lastAt, now) < d.lastOrderOlderThanDays)
      return false;
  }
  if (d.minOrders !== null && c.orders.count < d.minOrders) return false;
  if (d.minTotalBani !== null && c.orders.totalBani < d.minTotalBani) return false;
  if (d.rfm !== null && rfmGroup(c, now) !== d.rfm) return false;
  return true;
}

export type SegmentResult = {
  /** Contacts the rules select, before the consent filter. */
  matched: number;
  /** Contacts that may be written to. */
  eligible: number;
  byBasis: Record<ConsentBasis, number>;
  excluded: Record<Refusal, number>;
};

/** Applies rules and consent filter to every contact. Counts only: nothing here can leak an address. */
export function buildSegment(
  contacts: readonly Contact[],
  d: SegmentDefinition,
  ctx: ConsentContext,
): SegmentResult {
  const out: SegmentResult = {
    matched: 0,
    eligible: 0,
    byBasis: { opt_in: 0, soft_opt_in: 0 },
    excluded: { anonymized: 0, unsubscribed: 0, no_consent: 0 },
  };
  for (const c of contacts) {
    if (!matchesRules(c, d, ctx.now)) continue;
    out.matched++;
    const r = consentCheck(c, ctx);
    if (r.ok) {
      out.eligible++;
      out.byBasis[r.basis]++;
    } else out.excluded[r.reason]++;
  }
  return out;
}

/** The contacts a mail may go to (the campaign sender takes exactly these). */
export function eligibleContacts<T extends Contact>(
  contacts: readonly T[],
  d: SegmentDefinition,
  ctx: ConsentContext,
): T[] {
  return contacts.filter((c) => matchesRules(c, d, ctx.now) && consentCheck(c, ctx).ok);
}

// ---- the form ------------------------------------------------------------------------------------------------

export type SegmentForm = {
  name: string;
  source: string;
  locales: string[];
  categoryIds: string[];
  lastOrderWithinDays: string;
  lastOrderOlderThanDays: string;
  minOrders: string;
  /** RON, as typed. */
  minTotal: string;
  rfm: string;
};

const intOrNull = (s: string, max: number): number | null | 'bad' => {
  const t = s.trim();
  if (!t) return null;
  if (!/^\d{1,6}$/.test(t)) return 'bad';
  const n = Number(t);
  return n > max ? 'bad' : n;
};

/** RON as typed ("120", "120,50") to bani, or 'bad'. */
export function parseRon(s: string): number | null | 'bad' {
  const t = s.trim().replace(',', '.');
  if (!t) return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return 'bad';
  return Math.round(Number(t) * 100);
}

export function validateSegmentForm(raw: SegmentForm): {
  errors: Record<string, string>;
  name: string;
  definition: SegmentDefinition | null;
} {
  const errors: Record<string, string> = {};
  const name = raw.name.trim();
  if (!name) errors.name = 'required';
  else if (name.length > 80) errors.name = 'too_long';
  const source = (SEGMENT_SOURCES as readonly string[]).includes(raw.source)
    ? (raw.source as SegmentSource)
    : null;
  if (!source) errors.source = 'invalid';
  const locales = raw.locales.filter((l): l is ContactLocale => ['ro', 'hu', 'en'].includes(l));
  const within = intOrNull(raw.lastOrderWithinDays, 3650);
  const older = intOrNull(raw.lastOrderOlderThanDays, 3650);
  const minOrders = intOrNull(raw.minOrders, 1000);
  const minTotal = parseRon(raw.minTotal);
  if (within === 'bad') errors.lastOrderWithinDays = 'invalid';
  if (older === 'bad') errors.lastOrderOlderThanDays = 'invalid';
  if (minOrders === 'bad') errors.minOrders = 'invalid';
  if (minTotal === 'bad') errors.minTotal = 'invalid';
  if (typeof within === 'number' && typeof older === 'number' && older > within)
    errors.lastOrderOlderThanDays = 'out_of_range';
  const rfm = raw.rfm
    ? (RFM_GROUPS as readonly string[]).includes(raw.rfm)
      ? raw.rfm
      : 'bad'
    : null;
  if (rfm === 'bad') errors.rfm = 'invalid';
  if (Object.keys(errors).length || !source) return { errors, name, definition: null };
  return {
    errors: {},
    name,
    definition: {
      source,
      locales,
      categoryIds: [...new Set(raw.categoryIds.filter(Boolean))].slice(0, 50),
      lastOrderWithinDays: within as number | null,
      lastOrderOlderThanDays: older as number | null,
      minOrders: minOrders as number | null,
      minTotalBani: minTotal as number | null,
      rfm: rfm as RfmGroup | null,
    },
  };
}

/** Stored JSON back into a definition, ignoring anything unknown. */
export function parseDefinition(raw: unknown): SegmentDefinition {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
  return {
    source: (SEGMENT_SOURCES as readonly unknown[]).includes(o.source)
      ? (o.source as SegmentSource)
      : 'all',
    locales: Array.isArray(o.locales)
      ? o.locales.filter((l): l is ContactLocale => l === 'ro' || l === 'hu' || l === 'en')
      : [],
    categoryIds: Array.isArray(o.categoryIds)
      ? o.categoryIds.filter((x): x is string => typeof x === 'string')
      : [],
    lastOrderWithinDays: num(o.lastOrderWithinDays),
    lastOrderOlderThanDays: num(o.lastOrderOlderThanDays),
    minOrders: num(o.minOrders),
    minTotalBani: num(o.minTotalBani),
    rfm: (RFM_GROUPS as readonly unknown[]).includes(o.rfm) ? (o.rfm as RfmGroup) : null,
  };
}
