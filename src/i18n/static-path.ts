import { DEFAULT_LOCALE, routing, type AppLocale } from './routing';

type StaticHref = '/cart' | '/review' | '/newsletter/confirm' | '/newsletter/unsubscribe';

/**
 * The localised path of a parameterless page, for links in e-mails and other server-only code.
 * Same result as next-intl's `getPathname` (Romanian has no prefix), without loading the React
 * navigation module, so it also works in the worker and in plain unit tests.
 */
export function staticPath(locale: AppLocale, href: StaticHref): string {
  const entry = routing.pathnames[href] as string | Record<AppLocale, string>;
  const segment = typeof entry === 'string' ? entry : entry[locale];
  return locale === DEFAULT_LOCALE ? segment : `/${locale}${segment}`;
}
