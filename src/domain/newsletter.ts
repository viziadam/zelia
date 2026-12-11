/** Newsletter rules (SPEC 5.9): double opt-in, abandoned-cart timing, export rows. Pure and framework-free. */

export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'UNSUBSCRIBED';

export const NEWSLETTER_SETTING_KEYS = { abandonedCartHours: 'newsletter.abandonedCartHours' };

/** A pending request may be answered with a fresh confirmation mail at most this often. */
export const RESEND_AFTER_MS = 5 * 60_000;
/** The confirmation link works this long. */
export const CONFIRM_VALID_MS = 7 * 24 * 3600_000;

export type NewsletterConfig = {
  /** Hours of inactivity before the reminder goes out; 0 switches the reminder off. */
  abandonedCartHours: number;
};

// TODO(owner-decision): the abandoned-cart reminder delay; 24 hours, only to confirmed subscribers.
export const DEFAULT_NEWSLETTER_CONFIG: NewsletterConfig = { abandonedCartHours: 24 };

export const MAX_ABANDONED_HOURS = 168;

export function newsletterConfigFrom(raw: Record<string, unknown>): NewsletterConfig {
  const v = raw[NEWSLETTER_SETTING_KEYS.abandonedCartHours];
  return {
    abandonedCartHours:
      typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_ABANDONED_HOURS
        ? v
        : DEFAULT_NEWSLETTER_CONFIG.abandonedCartHours,
  };
}

export function validateNewsletterForm(raw: { abandonedCartHours: string }): {
  errors: Record<string, string>;
  data: NewsletterConfig | null;
} {
  const s = raw.abandonedCartHours.trim();
  if (!/^\d{1,3}$/.test(s)) return { errors: { abandonedCartHours: 'invalid' }, data: null };
  const n = Number(s);
  if (n > MAX_ABANDONED_HOURS)
    return { errors: { abandonedCartHours: 'out_of_range' }, data: null };
  return { errors: {}, data: { abandonedCartHours: n } };
}

/**
 * What a subscription request does. The visitor always sees the same answer ("check your inbox");
 * this only decides whether a mail is sent, so nobody can probe which addresses are subscribed.
 */
export function nextSubscriptionStep(
  existing: { status: SubscriptionStatus; requestedAt: Date } | null,
  now: Date,
): 'send' | 'skip' {
  if (!existing || existing.status === 'UNSUBSCRIBED') return 'send';
  if (existing.status === 'ACTIVE') return 'skip';
  return now.getTime() - existing.requestedAt.getTime() >= RESEND_AFTER_MS ? 'send' : 'skip';
}

export const confirmationExpiresAt = (requestedAt: Date): Date =>
  new Date(requestedAt.getTime() + CONFIRM_VALID_MS);

// ───────────── Abandoned cart ─────────────

/** A reminder for the same cart is sent again only after this long (and only if the cart changed since). */
export const ABANDONED_GAP_MS = 3 * 24 * 3600_000;
/** Carts older than this are forgotten: a reminder would only be noise. */
export const ABANDONED_MAX_AGE_MS = 7 * 24 * 3600_000;

export function isAbandonedCartDue(a: {
  delayHours: number;
  now: Date;
  updatedAt: Date;
  lastSentAt: Date | null;
  itemCount: number;
}): boolean {
  if (a.delayHours <= 0 || a.itemCount <= 0) return false;
  const idle = a.now.getTime() - a.updatedAt.getTime();
  if (idle < a.delayHours * 3600_000 || idle > ABANDONED_MAX_AGE_MS) return false;
  if (!a.lastSentAt) return true;
  // already reminded: only again when the cart changed after that reminder and enough time passed
  return (
    a.lastSentAt.getTime() < a.updatedAt.getTime() &&
    a.now.getTime() - a.lastSentAt.getTime() >= ABANDONED_GAP_MS
  );
}

// ───────────── Export ─────────────

export type SubscriberRow = {
  email: string;
  status: SubscriptionStatus;
  locale: string;
  source: string;
  consentAt: Date;
  confirmedAt: Date | null;
  unsubscribedAt: Date | null;
};

export const SUBSCRIBER_CSV_HEADER = [
  'email',
  'status',
  'locale',
  'source',
  'consent_at',
  'confirmed_at',
  'unsubscribed_at',
];

export function subscriberCsvRows(rows: SubscriberRow[]): string[][] {
  const iso = (d: Date | null) => (d ? d.toISOString() : '');
  return [
    SUBSCRIBER_CSV_HEADER,
    ...rows.map((r) => [
      r.email,
      r.status,
      r.locale,
      r.source,
      iso(r.consentAt),
      iso(r.confirmedAt),
      iso(r.unsubscribedAt),
    ]),
  ];
}

// ───────────── Provider adapter ─────────────

/**
 * A newsletter service (e.g. Brevo) the list can be mirrored to. Today the list only lives in our
 * own table and is exported as CSV; the shop talks to this interface, so a provider can be added later.
 */
export interface NewsletterProvider {
  readonly name: string;
  upsert(s: { email: string; locale: string }): Promise<void>;
  remove(email: string): Promise<void>;
}

export const storageOnlyProvider: NewsletterProvider = {
  name: 'storage',
  async upsert() {},
  async remove() {},
};

/** Test double: remembers what it was told. */
export function createRecordingProvider(): NewsletterProvider & { readonly active: Set<string> } {
  const active = new Set<string>();
  return {
    name: 'recording',
    active,
    async upsert(s) {
      active.add(s.email);
    },
    async remove(email) {
      active.delete(email);
    },
  };
}
