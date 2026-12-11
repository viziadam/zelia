import type { AppLocale } from '@/i18n/routing';

/** Static legal/info pages. Slugs are translated per locale (SPEC 3.1/3.3); content is admin-edited later. */
export const STATIC_PAGE_KEYS = [
  'terms',
  'privacy',
  'cookies',
  'delivery',
  'returns',
  'withdrawal',
  'contact',
  'about',
] as const;
export type StaticPageKey = (typeof STATIC_PAGE_KEYS)[number];

export const STATIC_PAGE_SLUGS: Record<StaticPageKey, Record<AppLocale, string>> = {
  terms: {
    ro: 'termeni-si-conditii',
    hu: 'altalanos-szerzodesi-feltetelek',
    en: 'terms-and-conditions',
  },
  privacy: {
    ro: 'politica-de-confidentialitate',
    hu: 'adatkezelesi-tajekoztato',
    en: 'privacy-policy',
  },
  cookies: { ro: 'politica-cookies', hu: 'cookie-szabalyzat', en: 'cookie-policy' },
  delivery: { ro: 'livrare-si-plata', hu: 'szallitas-es-fizetes', en: 'delivery-and-payment' },
  returns: {
    ro: 'retur-si-rambursare',
    hu: 'visszakuldes-es-visszateritees',
    en: 'returns-and-refunds',
  },
  withdrawal: { ro: 'formular-de-retragere', hu: 'elallasi-nyilatkozat', en: 'withdrawal-form' },
  contact: { ro: 'contact', hu: 'kapcsolat', en: 'contact' },
  about: { ro: 'despre-noi', hu: 'rolunk', en: 'about-us' },
};
