import { defineRouting } from 'next-intl/routing';

export const LOCALES = ['ro', 'hu', 'en'] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = 'ro';

/**
 * Translated route segments (spec 3.3). Romanian has no URL prefix, `/hu/...` and `/en/...` do.
 * Category pages live under the catch-all `/[...path]` (slugs are data, resolved per locale).
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
  localeDetection: false, // no automatic redirect (SEO); a discreet banner offers the switch instead
  localeCookie: { name: 'NEXT_LOCALE', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' },
  pathnames: {
    '/': '/',
    '/promotions': { ro: '/promotii', hu: '/akciok', en: '/promotions' },
    '/search': { ro: '/cautare', hu: '/kereses', en: '/search' },
    '/cart': { ro: '/cos', hu: '/kosar', en: '/cart' },
    '/checkout': { ro: '/finalizare-comanda', hu: '/penztar', en: '/checkout' },
    '/order/[publicId]/confirmation': {
      ro: '/comanda/[publicId]/confirmare',
      hu: '/rendeles/[publicId]/visszaigazolas',
      en: '/order/[publicId]/confirmation',
    },
    '/account': { ro: '/cont', hu: '/fiok', en: '/account' },
    '/account/login': { ro: '/cont/autentificare', hu: '/fiok/belepes', en: '/account/login' },
    '/account/register': {
      ro: '/cont/inregistrare',
      hu: '/fiok/regisztracio',
      en: '/account/register',
    },
    '/account/forgot-password': {
      ro: '/cont/parola-uitata',
      hu: '/fiok/elfelejtett-jelszo',
      en: '/account/forgot-password',
    },
    '/account/reset-password': {
      ro: '/cont/resetare-parola',
      hu: '/fiok/jelszo-visszaallitas',
      en: '/account/reset-password',
    },
    '/account/settings': { ro: '/cont/setari', hu: '/fiok/beallitasok', en: '/account/settings' },
    '/account/orders': { ro: '/cont/comenzi', hu: '/fiok/rendelesek', en: '/account/orders' },
    '/account/orders/[publicId]': {
      ro: '/cont/comenzi/[publicId]',
      hu: '/fiok/rendelesek/[publicId]',
      en: '/account/orders/[publicId]',
    },
    '/account/points': { ro: '/cont/puncte', hu: '/fiok/pontok', en: '/account/points' },
    '/account/addresses': { ro: '/cont/adrese', hu: '/fiok/cimek', en: '/account/addresses' },
    '/account/favorites': { ro: '/cont/favorite', hu: '/fiok/kedvencek', en: '/account/favorites' },
    '/newsletter/confirm': {
      ro: '/newsletter/confirmare',
      hu: '/hirlevel/megerosites',
      en: '/newsletter/confirm',
    },
    '/newsletter/unsubscribe': {
      ro: '/newsletter/dezabonare',
      hu: '/hirlevel/leiratkozas',
      en: '/newsletter/unsubscribe',
    },
    '/review': { ro: '/recenzie', hu: '/ertekeles', en: '/review' },
    '/wishlist': { ro: '/favorite', hu: '/kivansaglista', en: '/wishlist' },
    '/pages/[slug]': { ro: '/pagini/[slug]', hu: '/oldalak/[slug]', en: '/pages/[slug]' },
    '/guides': { ro: '/ghiduri', hu: '/utmutatok', en: '/guides' },
    '/guides/[slug]': { ro: '/ghiduri/[slug]', hu: '/utmutatok/[slug]', en: '/guides/[slug]' },
    '/p/[slug]': '/p/[slug]',
    '/[...path]': '/[...path]',
  },
});

export function isLocale(value: string): value is AppLocale {
  return (LOCALES as readonly string[]).includes(value);
}
