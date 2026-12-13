/**
 * Content editing rules (SPEC 5.10, S4.2): admin overrides of the fixed texts in the message catalogues
 * (storefront and e-mail), the grouping of the e-mail catalogue into the eight e-mails, and the
 * validation of an edited static page. Pure functions; no I/O.
 */
import { sanitizePageHtml } from './legal';

export const MESSAGE_APPS = ['shop', 'email'] as const;
export type MessageApp = (typeof MESSAGE_APPS)[number];

export const MESSAGE_VALUE_MAX = 2000;

// ───────────── Catalogue helpers ─────────────

/** `{ a: { b: 'x' } }` → `{ 'a.b': 'x' }`; non-string leaves are ignored. */
export function flattenMessages(obj: unknown, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out[key] = v;
    else if (v && typeof v === 'object') Object.assign(out, flattenMessages(v, key));
  }
  return out;
}

/** Distinct variable names used by a message (`{name}` and the argument of `{count, plural, …}`). */
export function placeholdersOf(message: string): string[] {
  const names: string[] = [];
  for (const m of message.matchAll(/\{\s*([A-Za-z_]\w*)\s*[,}]/g)) {
    if (!names.includes(m[1]!)) names.push(m[1]!);
  }
  return names;
}

const ICU_COMPLEX = /\{[^{}]*,\s*(plural|select|selectordinal)\b/;

/** ICU plural/select messages and rich-text messages (`<link>…</link>`) are not edited in the admin. */
export function isEditableMessage(base: string): boolean {
  return !ICU_COMPLEX.test(base) && !/[<>]/.test(base);
}

export type MessageCheck = 'ok' | 'empty' | 'tooLong' | 'notEditable' | 'markup' | 'placeholders';

/**
 * Checks an edited text against the base text. A text may use only the variables of the base text
 * (anything else would throw when the page is rendered) and no markup; clearing a text is done by
 * submitting the default again, so an empty value is an error.
 */
export function validateMessageValue(base: string, value: string): MessageCheck {
  if (!isEditableMessage(base)) return 'notEditable';
  if (value.trim() === '') return 'empty';
  if (value.length > MESSAGE_VALUE_MAX) return 'tooLong';
  if (/[<>]/.test(value)) return 'markup';
  const allowed = new Set(placeholdersOf(base));
  let rest = value;
  for (const m of value.matchAll(/\{([^{}]*)\}/g)) {
    const name = m[1]!.trim();
    if (!/^[A-Za-z_]\w*$/.test(name) || !allowed.has(name)) return 'placeholders';
    rest = rest.replace(m[0], '');
  }
  if (/[{}]/.test(rest)) return 'placeholders';
  return 'ok';
}

/** The catalogue with the overrides applied (only keys that exist as strings; the base is not mutated). */
export function applyOverrides<T extends Record<string, unknown>>(
  base: T,
  overrides: Record<string, string>,
): T {
  const keys = Object.keys(overrides);
  if (keys.length === 0) return base;
  const copy = structuredClone(base) as Record<string, unknown>;
  for (const key of keys) {
    const path = key.split('.');
    let node: unknown = copy;
    for (const part of path.slice(0, -1)) {
      node = node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined;
    }
    const last = path[path.length - 1]!;
    if (
      node &&
      typeof node === 'object' &&
      typeof (node as Record<string, unknown>)[last] === 'string'
    ) {
      (node as Record<string, unknown>)[last] = overrides[key];
    }
  }
  return copy as T;
}

// ───────────── E-mail templates ─────────────

export const EMAIL_TEMPLATE_KINDS = [
  'order_confirmation',
  'order_shipped',
  'order_cancelled',
  'password_reset',
  'newsletter_confirm',
  'abandoned_cart',
  'review_request',
  'invoice',
  'withdrawal_received',
] as const;
export type EmailTemplateKind = (typeof EMAIL_TEMPLATE_KINDS)[number];

export const isEmailTemplateKind = (v: unknown): v is EmailTemplateKind =>
  (EMAIL_TEMPLATE_KINDS as readonly unknown[]).includes(v);

const BODY_NAMESPACE: Record<EmailTemplateKind, string> = {
  order_confirmation: 'confirmation',
  order_shipped: 'shipped',
  order_cancelled: 'cancelled',
  password_reset: 'password_reset',
  newsletter_confirm: 'newsletter_confirm',
  abandoned_cart: 'abandoned_cart',
  review_request: 'review_request',
  invoice: 'invoice',
  withdrawal_received: 'withdrawal_received',
};

const FOOTER_KEY: Record<EmailTemplateKind, string> = {
  order_confirmation: 'footer',
  order_shipped: 'footer',
  order_cancelled: 'footer',
  password_reset: 'footerAccount',
  newsletter_confirm: 'footerNewsletter',
  abandoned_cart: 'footerMarketing',
  review_request: 'footerReview',
  invoice: 'footerInvoice',
  withdrawal_received: 'footerWithdrawal',
};

const isOrderKind = (k: EmailTemplateKind) => k.startsWith('order_');

/** The catalogue keys that make up one e-mail: subject, preheader, body texts, greeting, labels, footer. */
export function emailTemplateKeys(kind: EmailTemplateKind, allKeys: readonly string[]): string[] {
  const ns = `${BODY_NAMESPACE[kind]}.`;
  const have = new Set(allKeys);
  const pick = (pred: (k: string) => boolean) => allKeys.filter(pred);
  const out = [
    ...pick((k) => k === `subject.${kind}`),
    ...pick((k) => k === `preheader.${kind}`),
    ...pick((k) => k.startsWith(ns)),
    ...pick((k) => k === 'greeting' || k === 'greetingAnonymous'),
    ...(isOrderKind(kind) ? pick((k) => k.startsWith('labels.')) : []),
    ...(have.has(FOOTER_KEY[kind]) ? [FOOTER_KEY[kind]] : []),
  ];
  return out;
}

// ───────────── Static pages ─────────────

export type PageInput = { title: string; body: string; seoTitle: string; seoDescription: string };
export type PageValue = {
  title: string;
  body: string;
  seoTitle: string | null;
  seoDescription: string | null;
};

export const PAGE_LIMITS = {
  title: 200,
  body: 100_000,
  seoTitle: 120,
  seoDescription: 320,
} as const;

export function validatePageInput(
  input: PageInput,
): { ok: true; value: PageValue } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const title = input.title.trim();
  const body = sanitizePageHtml(input.body.trim());
  const seoTitle = input.seoTitle.trim();
  const seoDescription = input.seoDescription.trim();
  if (!title) errors.title = 'required';
  else if (title.length > PAGE_LIMITS.title) errors.title = 'tooLong';
  if (!input.body.trim() || !body.trim()) errors.body = 'required';
  else if (body.length > PAGE_LIMITS.body) errors.body = 'tooLong';
  if (seoTitle.length > PAGE_LIMITS.seoTitle) errors.seoTitle = 'tooLong';
  if (seoDescription.length > PAGE_LIMITS.seoDescription) errors.seoDescription = 'tooLong';
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { title, body, seoTitle: seoTitle || null, seoDescription: seoDescription || null },
  };
}
