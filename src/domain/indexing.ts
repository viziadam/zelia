/**
 * Crawling and indexing rules (S5.3): what the index may contain for a listing, how a removed product is
 * answered, which 404s are worth logging, and the IndexNow request. Pure functions.
 */

/** A category listing: base page and numbered pages are indexable, filtered or re-sorted lists are not. */
export function listingIndexing(a: {
  page: number;
  hasRefinement: boolean;
  /** The language version has its own translation (otherwise it is a copy of the Romanian page). */
  indexable: boolean;
}): { index: boolean; canonicalPage: number | null } {
  const index = a.indexable && !a.hasRefinement;
  // Every numbered page is its own canonical; a refined list points at the unfiltered first page.
  const canonicalPage = a.indexable && !a.hasRefinement && a.page > 1 ? a.page : null;
  return { index, canonicalPage };
}

export type RemovedProductMode = 'redirect' | 'gone';

export function parseRemovedProductMode(v: unknown): RemovedProductMode {
  return v === 'gone' ? 'gone' : 'redirect';
}

/** The answer for the address of an archived product: 301 to its category (or home), or 410. */
export function removedProductResponse(
  mode: RemovedProductMode,
  categoryPath: string | null,
  homePath: string,
): { status: 301; to: string } | { status: 410 } {
  return mode === 'gone' ? { status: 410 } : { status: 301, to: categoryPath ?? homePath };
}

const NOISE =
  /(\.(php|asp|aspx|jsp|cgi|env|git|sql|bak|zip|tar|gz|xml\.gz|map)(\/|$)|\/wp-|\/xmlrpc|\/\.well-known|\/phpmyadmin|\/cgi-bin)/i;
const STATIC = /\.(?:png|jpe?g|gif|webp|avif|svg|ico|css|js|woff2?|ttf|txt|xml|json)$/i;
export const MAX_LOGGED_PATH = 300;

/** A missing page a person (or a real crawler) could have meant: not scanner noise, not a missing asset. */
export function shouldLogNotFound(path: string): boolean {
  if (!path.startsWith('/') || path.length > MAX_LOGGED_PATH) return false;
  if (/^\/(admin|api|_next|dev)(\/|$)/.test(path)) return false;
  return !NOISE.test(path) && !STATIC.test(path);
}

/** Path without query/fragment and without a trailing slash, as stored in the log. */
export function normalizeLoggedPath(raw: string): string {
  const p = raw.split(/[?#]/)[0] ?? '';
  return p.length > 1 ? p.replace(/\/+$/, '') || '/' : p;
}

export const INDEXNOW_LIMIT = 10_000;

/** IndexNow JSON bodies (at most 10,000 URLs each); only URLs on the given host are accepted. */
export function buildIndexNowBodies(a: {
  host: string;
  key: string;
  keyLocation?: string;
  urls: string[];
}): { host: string; key: string; keyLocation?: string; urlList: string[] }[] {
  const own = [
    ...new Set(
      a.urls.filter((u) => {
        try {
          return new URL(u).host === a.host;
        } catch {
          return false;
        }
      }),
    ),
  ];
  const out: { host: string; key: string; keyLocation?: string; urlList: string[] }[] = [];
  for (let i = 0; i < own.length; i += INDEXNOW_LIMIT) {
    out.push({
      host: a.host,
      key: a.key,
      ...(a.keyLocation ? { keyLocation: a.keyLocation } : {}),
      urlList: own.slice(i, i + INDEXNOW_LIMIT),
    });
  }
  return out;
}

/** IndexNow keys are 8–128 characters of letters, digits and dashes. */
export const isValidIndexNowKey = (k: string) => /^[A-Za-z0-9-]{8,128}$/.test(k);

export type IndexingData = { removedProducts: RemovedProductMode; indexNowKey: string };

/** Admin form: what to answer for archived products, and the (optional) IndexNow key. */
export function parseIndexingForm(i: {
  removedProducts: string;
  indexNowKey: string;
}): { ok: true; data: IndexingData } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (i.removedProducts !== 'redirect' && i.removedProducts !== 'gone')
    errors.removedProducts = 'invalid';
  const key = i.indexNowKey.trim();
  if (key && !isValidIndexNowKey(key)) errors.indexNowKey = 'invalid';
  return Object.keys(errors).length
    ? { ok: false, errors }
    : {
        ok: true,
        data: { removedProducts: parseRemovedProductMode(i.removedProducts), indexNowKey: key },
      };
}
