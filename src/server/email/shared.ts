import type { EmailColors } from '@/domain/email-layout';
import type { AppLocale } from '@/i18n/routing';
import tokens from '../../../design-tokens.json';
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

export function emailTranslator(
  locale: AppLocale,
): (key: string, params?: Record<string, string | number>) => string {
  return (key, params = {}) =>
    lookup(CATALOGUES[locale], key).replace(/\{(\w+)\}/g, (_, k: string) =>
      String(params[k] ?? ''),
    );
}

export const emailColors: EmailColors = {
  bg: tokens.color.bg.value,
  surface: tokens.color.surface.value,
  text: tokens.color.text.value,
  muted: tokens.color['text-muted'].value,
  border: tokens.color['border-subtle'].value,
  accent: tokens.color['accent-clay-text'].value,
};
