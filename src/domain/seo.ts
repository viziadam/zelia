/**
 * SEO rules (SPEC 3.3, 4, 10): hreflang, what counts as translated, sitemap and robots output and the
 * redirect manager's validation. Pure functions, no framework or database access.
 */
import type { AppLocale } from '@/i18n/routing';

/** hreflang code per locale (SPEC 3.3). */
export const HREFLANG: Record<AppLocale, string> = { ro: 'ro-RO', hu: 'hu-RO', en: 'en' };

/**
 * hreflang -> path map for the languages that really exist for a page. `x-default` is the Romanian
 * version. Untranslated languages are left out: they would only show the Romanian text again.
 */
export function hreflangLanguages(
  paths: Partial<Record<AppLocale, string>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of ['ro', 'hu', 'en'] as const) {
    const p = paths[l];
    if (p) out[HREFLANG[l]] = p;
  }
  if (paths.ro) out['x-default'] = paths.ro;
  return out;
}

/**
 * Canonical + hreflang for a page. A language without its own translation shows the Romanian text,
 * so its URL points to the Romanian page as canonical and stays out of the index.
 */
export function seoLinks(
  locale: AppLocale,
  paths: Record<AppLocale, string>,
  translated: Record<AppLocale, boolean>,
): {
  canonical: string;
  languages: Record<string, string>;
  indexable: boolean;
} {
  const live = (l: AppLocale) => l === 'ro' || translated[l];
  const available: Partial<Record<AppLocale, string>> = {};
  for (const l of ['ro', 'hu', 'en'] as const) if (live(l)) available[l] = paths[l];
  const indexable = live(locale);
  return {
    canonical: indexable ? paths[locale] : paths.ro,
    languages: hreflangLanguages(available),
    indexable,
  };
}

/** A product counts as translated (and goes into the hu/en sitemap) with a name and a description. */
export function isTranslated(
  t:
    | { name: string; descriptionShort: string | null; descriptionLong: string | null }
    | null
    | undefined,
): boolean {
  if (!t) return false;
  return (
    t.name.trim() !== '' &&
    ((t.descriptionShort ?? '').trim() !== '' || (t.descriptionLong ?? '').trim() !== '')
  );
}

export function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export type SitemapEntry = {
  loc: string;
  lastmod?: Date;
  /** hreflang -> absolute URL. */
  alternates?: Record<string, string>;
  /** Images on the page (image sitemap); at most 1000 per URL are allowed, product pages have a handful. */
  images?: { loc: string; title?: string }[];
};

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

export function sitemapUrlsetXml(entries: SitemapEntry[]): string {
  const body = entries
    .map((e) => {
      const alt = Object.entries(e.alternates ?? {})
        .map(
          ([lang, href]) =>
            `<xhtml:link rel="alternate" hreflang="${xmlEscape(lang)}" href="${xmlEscape(href)}"/>`,
        )
        .join('');
      const mod = e.lastmod ? `<lastmod>${e.lastmod.toISOString().slice(0, 10)}</lastmod>` : '';
      const img = (e.images ?? [])
        .map(
          (i) =>
            `<image:image><image:loc>${xmlEscape(i.loc)}</image:loc>${
              i.title ? `<image:title>${xmlEscape(i.title)}</image:title>` : ''
            }</image:image>`,
        )
        .join('');
      return `<url><loc>${xmlEscape(e.loc)}</loc>${mod}${alt}${img}</url>`;
    })
    .join('\n');
  return (
    XML_HEAD +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n' +
    (body ? body + '\n' : '') +
    '</urlset>\n'
  );
}

export function sitemapIndexXml(urls: string[]): string {
  const body = urls.map((u) => `<sitemap><loc>${xmlEscape(u)}</loc></sitemap>`).join('\n');
  return (
    XML_HEAD +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    (body ? body + '\n' : '') +
    '</sitemapindex>\n'
  );
}

/** First path segments of the private flows, per locale (cart, checkout, account, order, search, wishlist). */
const PRIVATE_SEGMENTS: Record<AppLocale, string[]> = {
  ro: ['cos', 'finalizare-comanda', 'cont', 'comanda', 'cautare', 'favorite'],
  hu: ['kosar', 'penztar', 'fiok', 'rendeles', 'kereses', 'kivansaglista'],
  en: ['cart', 'checkout', 'account', 'order', 'search', 'wishlist'],
};

export function robotsTxt(siteUrl: string): string {
  const lines = ['User-agent: *', 'Disallow: /admin', 'Disallow: /api/'];
  for (const l of ['ro', 'hu', 'en'] as const) {
    const prefix = l === 'ro' ? '' : `/${l}`;
    for (const seg of PRIVATE_SEGMENTS[l]) {
      // `$` / trailing slash so a category whose slug merely starts with the segment stays crawlable.
      lines.push(`Disallow: ${prefix}/${seg}$`, `Disallow: ${prefix}/${seg}/`);
    }
  }
  lines.push('', `Sitemap: ${siteUrl.replace(/\/+$/, '')}/sitemap.xml`, '');
  return lines.join('\n');
}

// ───────────────────────────── Redirect manager ─────────────────────────────

export const REDIRECT_STATUSES = [301, 302, 307, 308] as const;
const MAX_HOPS = 10;

/** Path form used for matching: leading slash, no trailing slash (except the root). */
export function normalizePath(p: string): string {
  const withSlash = p.startsWith('/') ? p : `/${p}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') || '/' : withSlash;
}

const isAbsolute = (s: string) => /^https?:\/\//i.test(s);

export type RedirectInput = { from: string; to: string; status: number };
export type RedirectValue = { fromPath: string; toPath: string; statusCode: number };

/** `existing` maps every stored source path to its target (used for duplicate and loop checks). */
export function validateRedirect(
  input: RedirectInput,
  existing: ReadonlyMap<string, string>,
): { ok: true; value: RedirectValue } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const rawFrom = input.from.trim();
  const rawTo = input.to.trim();

  let from = '';
  if (rawFrom === '') errors.from = 'required';
  else if (/[?#\s]/.test(rawFrom) || isAbsolute(rawFrom) || rawFrom.startsWith('//')) {
    errors.from = 'invalid';
  } else {
    from = normalizePath(rawFrom);
    if (/^\/(admin|api|_next)(\/|$)/.test(from)) errors.from = 'reserved';
    else if (existing.has(from)) errors.from = 'duplicate';
  }

  let to = '';
  if (rawTo === '') errors.to = 'required';
  else if (isAbsolute(rawTo)) {
    try {
      new URL(rawTo);
      to = rawTo;
    } catch {
      errors.to = 'invalid';
    }
  } else if (/\s/.test(rawTo) || rawTo.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(rawTo)) {
    errors.to = 'invalid';
  } else {
    const [path, ...rest] = rawTo.split(/([?#])/);
    to = normalizePath(path!) + rest.join('');
  }

  if (!(REDIRECT_STATUSES as readonly number[]).includes(input.status)) errors.status = 'invalid';

  if (!errors.from && !errors.to) {
    if (normalizePath(to.split(/[?#]/)[0]!) === from && !isAbsolute(to)) errors.to = 'self';
    else {
      let cur = to;
      for (let i = 0; i < MAX_HOPS && !isAbsolute(cur); i++) {
        const key = normalizePath(cur.split(/[?#]/)[0]!);
        if (key === from) {
          errors.to = 'loop';
          break;
        }
        const hop = existing.get(key);
        if (hop === undefined) break;
        cur = hop;
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { fromPath: from, toPath: to, statusCode: input.status } };
}

/** Follows redirect chains (a -> b -> c). Null when nothing matches or the chain loops. */
export function resolveRedirect(
  map: ReadonlyMap<string, { toPath: string; statusCode: number }>,
  path: string,
): { toPath: string; statusCode: number } | null {
  const first = map.get(normalizePath(path));
  if (!first) return null;
  let current = first;
  const seen = new Set([normalizePath(path)]);
  for (let i = 0; i < MAX_HOPS; i++) {
    if (isAbsolute(current.toPath)) return current;
    const key = normalizePath(current.toPath.split(/[?#]/)[0]!);
    if (seen.has(key)) return null;
    seen.add(key);
    const next = map.get(key);
    if (!next) return current;
    current = { toPath: next.toPath, statusCode: first.statusCode };
  }
  return null;
}
