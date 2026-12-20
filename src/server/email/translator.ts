import type { AppLocale } from '@/i18n/routing';
import enMessages from '../../../messages/email/en.json';
import huMessages from '../../../messages/email/hu.json';
import roMessages from '../../../messages/email/ro.json';

const CATALOGUES: Record<AppLocale, unknown> = { ro: roMessages, hu: huMessages, en: enMessages };

const lookup = (obj: unknown, path: string): string => {
  const v = path
    .split('.')
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], obj);
  return typeof v === 'string' ? v : path;
};

export type EmailTranslator = (key: string, params?: Record<string, string | number>) => string;

/** The e-mail catalogue of a language; `overrides` (admin-edited texts, `key → value`) win over it. */
export function emailTranslator(
  locale: AppLocale,
  overrides: Record<string, string> = {},
): EmailTranslator {
  return (key, params = {}) =>
    (overrides[key] ?? lookup(CATALOGUES[locale], key)).replace(/\{(\w+)\}/g, (_, k: string) =>
      String(params[k] ?? ''),
    );
}
