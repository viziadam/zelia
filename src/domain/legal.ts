/**
 * Legal minimum (SPEC 8.1, S1.16): static page rendering rules, cookie consent rules (Google
 * Consent Mode v2), the withdrawal form and its downloadable sample. Pure functions. No legal text
 * is written here: the pages carry only the placeholder for the lawyer.
 */

export const LEGAL_PLACEHOLDER = '[JOGÁSZ TÖLTI KI]';

// ───────────── Page body sanitising ─────────────

const ALLOWED = new Set(['p', 'em', 'strong', 'b', 'i', 'br', 'h2', 'h3', 'ul', 'ol', 'li', 'a']);
const VOID = new Set(['br']);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed']);
const SAFE_HREF = /^(https?:\/\/|mailto:|tel:|\/(?!\/))/i;

const escapeText = (s: string) =>
  s
    .replace(/&(?!(?:[a-z]{2,8}|#\d{1,6}|#x[0-9a-f]{1,6});)/gi, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const escapeAttr = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/**
 * Reduces admin-edited page HTML to a small safe subset: paragraphs, emphasis, headings, lists and
 * links to http(s)/mailto/tel/relative targets. Everything else (scripts, styles, event handlers,
 * unknown tags, `javascript:` links) is removed; unbalanced tags are closed.
 */
export function sanitizePageHtml(html: string): string {
  const out: string[] = [];
  const open: string[] = [];
  let skipUntil: string | null = null;
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
  let last = 0;
  const text = (s: string) => {
    if (!skipUntil) out.push(escapeText(s));
  };
  for (let m = re.exec(html); m; m = re.exec(html)) {
    text(html.slice(last, m.index));
    last = m.index + m[0].length;
    const closing = m[1] === '/';
    const tag = m[2]!.toLowerCase();
    if (skipUntil) {
      if (closing && tag === skipUntil) skipUntil = null;
      continue;
    }
    if (DROP_WITH_CONTENT.has(tag)) {
      if (!closing) skipUntil = tag;
      continue;
    }
    if (!ALLOWED.has(tag)) continue;
    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at < 0) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }
    if (VOID.has(tag)) {
      out.push(`<${tag}>`);
      continue;
    }
    if (tag === 'a') {
      const href = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(m[3]!);
      const target = (href?.[1] ?? href?.[2] ?? '').trim();
      out.push(
        SAFE_HREF.test(target)
          ? `<a href="${escapeAttr(target)}" rel="noopener noreferrer">`
          : '<a>',
      );
    } else out.push(`<${tag}>`);
    open.push(tag);
  }
  text(html.slice(last));
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join('');
}

// ───────────── Cookie consent ─────────────

export type ConsentChoice = { statistics: boolean; marketing: boolean };
export type ConsentCategory = 'statistics' | 'marketing';

/** Tracking code may load only after the visitor said yes to its category. */
export const trackingAllowed = (
  consent: Partial<ConsentChoice> | null | undefined,
  category: ConsentCategory,
): boolean => consent?.[category] === true;

export type ConsentModeState = Record<
  'ad_storage' | 'ad_user_data' | 'ad_personalization' | 'analytics_storage',
  'granted' | 'denied'
>;

/** Google Consent Mode v2 signals; marketing drives the three ad signals, statistics analytics. */
export function consentModeState(
  consent: Partial<ConsentChoice> | null | undefined,
): ConsentModeState {
  const ads = trackingAllowed(consent, 'marketing') ? 'granted' : 'denied';
  return {
    ad_storage: ads,
    ad_user_data: ads,
    ad_personalization: ads,
    analytics_storage: trackingAllowed(consent, 'statistics') ? 'granted' : 'denied',
  };
}

export const CONSENT_DEFAULT: ConsentModeState = consentModeState(null);

/** What goes into the consent log for one banner decision: one row per optional category. */
export function cookieConsentEntries(
  c: ConsentChoice,
): { kind: 'COOKIES_STATISTICS' | 'COOKIES_MARKETING'; granted: boolean }[] {
  return [
    { kind: 'COOKIES_STATISTICS', granted: c.statistics },
    { kind: 'COOKIES_MARKETING', granted: c.marketing },
  ];
}

/** Reads the JSON body of the consent request; anything but two booleans is refused. */
export function parseConsentRequest(
  body: unknown,
): { statistics: boolean; marketing: boolean } | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  if (typeof b.statistics !== 'boolean' || typeof b.marketing !== 'boolean') return null;
  return { statistics: b.statistics, marketing: b.marketing };
}

// ───────────── Withdrawal form ─────────────

export type WithdrawalInput = {
  name: string;
  email: string;
  orderNumber: string;
  items: string;
  reason: string;
};
export type WithdrawalData = {
  name: string;
  email: string;
  orderNumber: number;
  items: string;
  reason: string;
};
export type WithdrawalErrors = Partial<
  Record<keyof WithdrawalInput, 'required' | 'invalid' | 'too_long'>
>;

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Name, e-mail and order number are required; items and reason are free text. */
export function validateWithdrawal(
  i: WithdrawalInput,
): { ok: true; data: WithdrawalData } | { ok: false; errors: WithdrawalErrors } {
  const errors: WithdrawalErrors = {};
  const name = i.name.trim();
  const email = i.email.trim();
  const orderNumber = i.orderNumber.trim().replace(/^#/, '');
  const items = i.items.trim();
  const reason = i.reason.trim();
  if (!name) errors.name = 'required';
  else if (name.length > 120) errors.name = 'too_long';
  else if (CONTROL.test(name)) errors.name = 'invalid';
  if (!email) errors.email = 'required';
  else if (email.length > 160 || !EMAIL.test(email)) errors.email = 'invalid';
  if (!orderNumber) errors.orderNumber = 'required';
  else if (!/^\d{1,9}$/.test(orderNumber)) errors.orderNumber = 'invalid';
  for (const [field, v] of [
    ['items', items],
    ['reason', reason],
  ] as const) {
    if (v.length > 1000) errors[field] = 'too_long';
    else if (CONTROL.test(v)) errors[field] = 'invalid';
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { name, email, orderNumber: Number(orderNumber), items, reason } };
}

/**
 * The downloadable model withdrawal form: seller block, a line for the lawyer's wording and the
 * fields to fill in. The wording itself is never generated here.
 */
export function withdrawalSampleText(a: {
  title: string;
  seller: string[];
  fields: string[];
}): string {
  return [
    a.title,
    '',
    ...a.seller.filter(Boolean),
    '',
    LEGAL_PLACEHOLDER,
    '',
    ...a.fields.map((f) => `${f}: ____________________________`),
    '',
  ].join('\r\n');
}
