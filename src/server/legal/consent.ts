import type { ConsentChoice } from '@/domain/legal';
import { cookieConsentEntries } from '@/domain/legal';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import enShop from '../../../messages/shop/en.json';
import huShop from '../../../messages/shop/hu.json';
import roShop from '../../../messages/shop/ro.json';

const SHOP = { ro: roShop, hu: huShop, en: enShop } as const;

/** Strips the rich-text tags (`<terms>…</terms>`) so the log keeps the sentence the visitor read. */
const plain = (s: string) => s.replace(/<\/?[a-z]+>/g, '');

/**
 * The exact wording shown to the visitor, per language: what the consent log stores (SPEC 8.1:
 * when, to what, with which text). Read straight from the shop catalogues.
 */
export function consentTexts(locale: AppLocale): {
  cookies: string;
  terms: string;
  newsletter: string;
} {
  const m = SHOP[locale];
  return {
    cookies: `${m.cookie.title}. ${m.cookie.text}`,
    terms: plain(m.checkout.terms),
    newsletter: plain(m.checkout.newsletter),
  };
}

/** Records a cookie-banner decision: one row per optional category, newest wins when read back. */
export async function logCookieConsent(a: {
  subject: string;
  choice: ConsentChoice;
  locale: AppLocale;
}): Promise<void> {
  const text = consentTexts(a.locale).cookies;
  await prisma.consentLog.createMany({
    data: cookieConsentEntries(a.choice).map((e) => ({
      subject: a.subject,
      kind: e.kind,
      granted: e.granted,
      text,
      locale: a.locale,
    })),
  });
}
