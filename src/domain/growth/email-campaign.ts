/**
 * The e-mail channel of a campaign (S9.3): copy limits, the state machine, the rendered mail, the daily send limit,
 * statistics and the schedule rule. Pure; the Brevo calls and the AI live in `src/server`.
 */
import { emailShell, escapeHtml, type EmailColors } from '@/domain/email-layout';
import { FIELD_LIMITS } from './quality-checks';

export const EMAIL_LOCALES = ['ro', 'hu', 'en'] as const;
export type EmailLocale = (typeof EMAIL_LOCALES)[number];
export const isEmailLocale = (v: unknown): v is EmailLocale =>
  EMAIL_LOCALES.includes(v as EmailLocale);

// ---- state machine -------------------------------------------------------------------------------------------

/** draft: being written; scheduled: approved and handed to Brevo; sent: Brevo reports it as sent. */
export const EMAIL_STATUSES = ['draft', 'scheduled', 'sent'] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];
export const isEmailStatus = (v: unknown): v is EmailStatus =>
  EMAIL_STATUSES.includes(v as EmailStatus);

const NEXT: Record<EmailStatus, readonly EmailStatus[]> = {
  draft: ['scheduled'],
  scheduled: ['sent'],
  sent: [],
};
export const canMoveEmail = (from: EmailStatus, to: EmailStatus): boolean =>
  NEXT[from].includes(to);
/** Only a draft may be edited; once approved the text is what the recipients get. */
export const isEditable = (s: EmailStatus): boolean => s === 'draft';

// ---- the copy ------------------------------------------------------------------------------------------------

export const SUBJECT_VARIANTS = 3;
export const LIMITS = {
  subject: FIELD_LIMITS.email_subject.max,
  preheader: FIELD_LIMITS.email_preheader.max,
  headline: 80,
  intro: 1500,
  cta: 40,
} as const;

export type EmailCopy = {
  /** The variants the AI proposed; the owner picks one (or edits it). */
  subjects: string[];
  subjectIndex: number;
  preheader: string;
  headline: string;
  intro: string;
  cta: string;
};

const chars = (s: string) => [...s.trim()].length;

/** Field error codes, the same ones the settings forms translate (`settings.fieldError.*`). */
export function validateCopy(c: EmailCopy): Record<string, string> {
  const e: Record<string, string> = {};
  const subject = c.subjects[c.subjectIndex] ?? '';
  if (!subject.trim()) e.subject = 'required';
  else if (chars(subject) > LIMITS.subject) e.subject = 'too_long';
  if (!c.preheader.trim()) e.preheader = 'required';
  else if (chars(c.preheader) > LIMITS.preheader) e.preheader = 'too_long';
  if (!c.headline.trim()) e.headline = 'required';
  else if (chars(c.headline) > LIMITS.headline) e.headline = 'too_long';
  if (!c.intro.trim()) e.intro = 'required';
  else if (chars(c.intro) > LIMITS.intro) e.intro = 'too_long';
  if (!c.cta.trim()) e.cta = 'required';
  else if (chars(c.cta) > LIMITS.cta) e.cta = 'too_long';
  return e;
}

/** What comes back from the AI or the form, forced into the limits' shape (never throws). */
export function normalizeSubjects(list: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const s = raw.trim().replace(/\s+/g, ' ');
    if (s && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out.slice(0, SUBJECT_VARIANTS);
}

// ---- the mail ------------------------------------------------------------------------------------------------

export type MailProduct = {
  sku: string;
  name: string;
  /** Formatted by the caller from the real price. */
  price: string;
  url: string;
  imageUrl: string | null;
};

export type SellerInfo = { name: string; address: string; taxId: string };

type FooterText = { why: string; unsubscribe: string; seller: string };
const FOOTER: Record<EmailLocale, FooterText> = {
  ro: {
    why: 'Primești acest e-mail pentru că ești abonat la newsletter sau client al magazinului nostru.',
    unsubscribe: 'Dezabonare',
    seller: 'Vânzător',
  },
  hu: {
    why: 'Azért kaptad ezt a levelet, mert feliratkoztál a hírlevelünkre, vagy vásároltál nálunk.',
    unsubscribe: 'Leiratkozás',
    seller: 'Eladó',
  },
  en: {
    why: 'You receive this e-mail because you subscribed to our newsletter or are a customer of our shop.',
    unsubscribe: 'Unsubscribe',
    seller: 'Seller',
  },
};

/** Brevo replaces this in every mail with the personal unsubscribe link of the recipient. */
export const BREVO_UNSUBSCRIBE = '{{ unsubscribe }}';

const paragraphs = (text: string): string[] =>
  text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

/** The UTM tags every link of the mail carries, so the orders can be attributed to the campaign. */
export function withUtm(url: string, utmCampaign: string): string {
  try {
    const u = new URL(url);
    u.searchParams.set('utm_source', 'brevo');
    u.searchParams.set('utm_medium', 'email');
    u.searchParams.set('utm_campaign', utmCampaign);
    return u.toString();
  } catch {
    return url;
  }
}

export type RenderInput = {
  locale: EmailLocale;
  brand: string;
  copy: EmailCopy;
  products: readonly MailProduct[];
  seller: SellerInfo;
  shopUrl: string;
  utmCampaign: string;
  /** `BREVO_UNSUBSCRIBE` for the real mail, a page address for the test mail. */
  unsubscribeHref: string;
  colors: EmailColors;
};

/**
 * The finished mail: the shared e-mail frame, a headline, the intro, real product blocks and one button. Every
 * link carries the UTM tags; the footer names the seller and carries the unsubscribe link (Legea 506/2004).
 */
export function renderCampaignEmail(a: RenderInput): {
  subject: string;
  html: string;
  text: string;
} {
  const c = a.colors;
  const subject = (a.copy.subjects[a.copy.subjectIndex] ?? '').trim();
  const footer = FOOTER[a.locale];
  const button = (href: string, label: string) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;background:${c.text};color:${c.surface};padding:12px 20px;text-decoration:none;font-size:15px;">${escapeHtml(label)}</a>`;
  const productRow = (p: MailProduct) =>
    `<tr><td style="padding:12px 0;border-top:1px solid ${c.border};">` +
    (p.imageUrl
      ? `<img src="${escapeHtml(p.imageUrl)}" alt="${escapeHtml(p.name)}" width="96" style="display:block;float:left;margin-right:12px;max-width:96px;height:auto;">`
      : '') +
    `<a href="${escapeHtml(withUtm(p.url, a.utmCampaign))}" style="color:${c.text};font-weight:600;text-decoration:none;">${escapeHtml(p.name)}</a>` +
    `<br><span style="color:${c.muted};">${escapeHtml(p.price)}</span></td></tr>`;
  const bodyHtml =
    `<h1 style="margin:0 0 12px;font-size:22px;line-height:28px;">${escapeHtml(a.copy.headline)}</h1>` +
    paragraphs(a.copy.intro)
      .map(
        (p) => `<p style="margin:0 0 12px;font-size:15px;line-height:22px;">${escapeHtml(p)}</p>`,
      )
      .join('') +
    (a.products.length
      ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:8px 0 16px;">${a.products.map(productRow).join('')}</table>`
      : '') +
    `<p style="margin:16px 0 0;">${button(withUtm(a.shopUrl, a.utmCampaign), a.copy.cta)}</p>`;
  const sellerLine = [a.seller.name, a.seller.address, a.seller.taxId].filter(Boolean).join(' · ');
  const footerText = `${footer.why} ${footer.seller}: ${sellerLine || a.brand}.`;
  const html = emailShell({
    locale: a.locale,
    brand: a.brand,
    subject,
    preheader: a.copy.preheader,
    footer: footerText,
    bodyHtml: bodyHtml,
    colors: c,
  }).replace(
    '</td></tr></table></body></html>',
    `<p style="max-width:600px;margin:8px 0 0;font-size:12px;"><a href="${escapeHtml(a.unsubscribeHref)}" style="color:${c.muted};">${escapeHtml(footer.unsubscribe)}</a></p></td></tr></table></body></html>`,
  );
  const text = [
    a.copy.headline,
    '',
    a.copy.intro,
    '',
    ...a.products.map((p) => `${p.name} – ${p.price}\n${withUtm(p.url, a.utmCampaign)}`),
    '',
    `${a.copy.cta}: ${withUtm(a.shopUrl, a.utmCampaign)}`,
    '',
    footerText,
    `${footer.unsubscribe}: ${a.unsubscribeHref}`,
  ].join('\n');
  return { subject, html, text };
}

// ---- the daily send limit ------------------------------------------------------------------------------------

/** The Brevo free plan sends 300 mails a day; the owner sets the real number of the plan. */
export const DEFAULT_DAILY_LIMIT = 300;

export type LimitCheck = {
  ok: boolean;
  /** Mails still free that day, before this campaign. */
  remaining: number;
  /** How many recipients do not fit. */
  over: number;
};

export function dailyLimitCheck(a: {
  limit: number;
  alreadyScheduled: number;
  recipients: number;
}): LimitCheck {
  const remaining = Math.max(0, a.limit - a.alreadyScheduled);
  const over = Math.max(0, a.recipients - remaining);
  return { ok: over === 0 && a.recipients > 0, remaining, over };
}

/** Whether the owner's number is a usable limit. */
export const parseDailyLimit = (raw: string): number | null => {
  const t = raw.trim();
  if (!/^\d{1,7}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 ? n : null;
};

// ---- the schedule ----------------------------------------------------------------------------------------------

const MIN_LEAD_MS = 10 * 60_000;
const MAX_AHEAD_MS = 90 * 86_400_000;

export function checkSchedule(at: Date, now: Date): 'ok' | 'invalid' | 'too_soon' | 'too_far' {
  if (Number.isNaN(at.getTime())) return 'invalid';
  if (at.getTime() < now.getTime() + MIN_LEAD_MS) return 'too_soon';
  if (at.getTime() > now.getTime() + MAX_AHEAD_MS) return 'too_far';
  return 'ok';
}

// ---- statistics ----------------------------------------------------------------------------------------------

export type EmailStats = {
  sent: number;
  delivered: number;
  uniqueViews: number;
  uniqueClicks: number;
  unsubscriptions: number;
  hardBounces: number;
  softBounces: number;
  complaints: number;
};
export const EMPTY_STATS: EmailStats = {
  sent: 0,
  delivered: 0,
  uniqueViews: 0,
  uniqueClicks: 0,
  unsubscriptions: 0,
  hardBounces: 0,
  softBounces: 0,
  complaints: 0,
};

const count = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

/** Reads what Brevo (or a stored row) holds; unknown fields count as 0. */
export function parseStats(raw: unknown): EmailStats {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    sent: count(o.sent),
    delivered: count(o.delivered),
    uniqueViews: count(o.uniqueViews),
    uniqueClicks: count(o.uniqueClicks),
    unsubscriptions: count(o.unsubscriptions),
    hardBounces: count(o.hardBounces),
    softBounces: count(o.softBounces),
    complaints: count(o.complaints),
  };
}

const pct = (part: number, whole: number): number | null =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;

/** Rates in percent with one decimal, against the delivered mails; null while nothing was delivered. */
export function statsRates(s: EmailStats): {
  open: number | null;
  click: number | null;
  unsubscribe: number | null;
  bounce: number | null;
} {
  return {
    open: pct(s.uniqueViews, s.delivered),
    click: pct(s.uniqueClicks, s.delivered),
    unsubscribe: pct(s.unsubscriptions, s.delivered),
    bounce: pct(s.hardBounces + s.softBounces, s.sent),
  };
}

/** A complaint or unsubscribe rate this high is a warning sign for the sender reputation. */
export const UNSUBSCRIBE_WARN_PERCENT = 1;

// ---- the schedule as typed -------------------------------------------------------------------------------------

const BUCHAREST = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const bucharestLocal = (d: Date) => BUCHAREST.format(d).replace(' ', 'T');

/** "2026-12-12T10:00" typed in a datetime-local field, read as Bucharest time; null when it is not a real time. */
export function parseBucharestLocal(local: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  for (const offset of [2, 3]) {
    const candidate = new Date(Date.UTC(y, mo - 1, d, h - offset, mi));
    if (bucharestLocal(candidate) === local.trim()) return candidate;
  }
  return null;
}
