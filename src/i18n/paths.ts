import { DEFAULT_LOCALE, routing, type AppLocale } from './routing';

type Template = keyof typeof routing.pathnames;

/**
 * The public path of a route in a language, built from the routing table without the Next.js
 * navigation runtime (so server jobs, sitemaps and tests can use it). Same result as next-intl's
 * `getPathname`: Romanian has no prefix, `/hu` and `/en` do.
 */
export function localizedPath(
  locale: AppLocale,
  template: Template,
  params: Record<string, string | string[]> = {},
): string {
  const entry = routing.pathnames[template] as string | Record<AppLocale, string>;
  const pattern = typeof entry === 'string' ? entry : entry[locale];
  const body = pattern
    .replace(/\[\.\.\.(\w+)\]/g, (_, k: string) =>
      [params[k] ?? []].flat().map(encodeURIComponent).join('/'),
    )
    .replace(/\[(\w+)\]/g, (_, k: string) => encodeURIComponent(String(params[k] ?? '')));
  const prefix = locale === DEFAULT_LOCALE ? '' : `/${locale}`;
  const path = body === '/' ? prefix : prefix + body;
  return path === '' ? '/' : path;
}
