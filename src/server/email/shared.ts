import type { EmailColors } from '@/domain/email-layout';
import type { AppLocale } from '@/i18n/routing';
import { loadOverrides } from '@/server/messages';
import { emailTranslator, type EmailTranslator } from './translator';
import tokens from '../../../design-tokens.json';

/**
 * Like `emailTranslator`, with the texts the admin edited. Read fresh on every send (no cache: the
 * worker runs in its own process); a database problem falls back to the plain catalogue.
 */
export async function loadEmailTranslator(locale: AppLocale): Promise<EmailTranslator> {
  try {
    return emailTranslator(locale, await loadOverrides('email', locale));
  } catch {
    return emailTranslator(locale);
  }
}

export const emailColors: EmailColors = {
  bg: tokens.color.bg.value,
  surface: tokens.color.surface.value,
  text: tokens.color.text.value,
  muted: tokens.color['text-muted'].value,
  border: tokens.color['border-subtle'].value,
  accent: tokens.color['accent-clay-text'].value,
};
