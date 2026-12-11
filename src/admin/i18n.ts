import IntlMessageFormat from 'intl-messageformat';

export const ADMIN_LOCALES = ['hu', 'en'] as const;
export type AdminLocale = (typeof ADMIN_LOCALES)[number];
export const DEFAULT_ADMIN_LOCALE: AdminLocale = 'hu';
export const ADMIN_LOCALE_COOKIE = 'ADMIN_LOCALE';

export type AdminMessages = { [key: string]: string | AdminMessages };
export type Translate = (key: string, values?: Record<string, string | number>) => string;

export const isAdminLocale = (v: unknown): v is AdminLocale => v === 'hu' || v === 'en';

function lookup(messages: AdminMessages, key: string): string | undefined {
  let cur: string | AdminMessages | undefined = messages;
  for (const part of key.split('.')) {
    if (cur == null || typeof cur === 'string') return undefined;
    cur = cur[part];
  }
  return typeof cur === 'string' ? cur : undefined;
}

/** Translator with ICU MessageFormat (plurals, placeholders). Missing keys return the key itself. */
export function createTranslator(
  locale: AdminLocale,
  messages: AdminMessages,
  fallback?: AdminMessages,
): Translate {
  return (key, values) => {
    const msg = lookup(messages, key) ?? (fallback ? lookup(fallback, key) : undefined);
    if (msg === undefined) return key;
    if (!values && !msg.includes('{')) return msg;
    return String(new IntlMessageFormat(msg, locale).format(values));
  };
}

export async function loadAdminMessages(locale: AdminLocale): Promise<AdminMessages> {
  return (await import(`../../messages/admin/${locale}.json`)).default as AdminMessages;
}
