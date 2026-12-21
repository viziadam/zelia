import { normalizePath } from '@/domain/seo';
import {
  parseRemovedProductMode,
  removedProductResponse,
  type RemovedProductMode,
} from '@/domain/indexing';
import { localizedPath } from '@/i18n/paths';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { loadCategoryPaths } from '@/server/seo/paths';

export const REMOVED_PRODUCTS_KEY = 'seo.removedProducts';

type Answer = { status: 301; toPath: string } | { status: 410 };
const TTL_MS = 5_000;
let cache: { at: number; map: Map<string, Answer> } | null = null;

/**
 * Addresses of archived products (every language) and what to answer for them: 301 to the product's
 * category (home when it has none) or 410, per the SEO setting. Cached for a few seconds, like the
 * redirect table, because the proxy asks on every page request.
 */
async function loadMap(): Promise<Map<string, Answer>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.map;
  const mode = await removedProductMode();
  const rows = await prisma.productTranslation.findMany({
    where: { product: { status: 'ARCHIVED' } },
    select: {
      locale: true,
      slug: true,
      product: {
        select: { categories: { select: { categoryId: true, isPrimary: true } } },
      },
    },
  });
  const map = new Map<string, Answer>();
  if (rows.length > 0) {
    const cats = await loadCategoryPaths();
    for (const r of rows) {
      const locale = r.locale as AppLocale;
      const primary =
        r.product.categories.find((c) => c.isPrimary) ?? r.product.categories[0] ?? null;
      const categoryPath = primary ? (cats.get(primary.categoryId)?.[locale] ?? null) : null;
      const answer = removedProductResponse(mode, categoryPath, localizedPath(locale, '/'));
      map.set(
        normalizePath(localizedPath(locale, '/p/[slug]', { slug: r.slug })),
        answer.status === 410 ? { status: 410 } : { status: 301, toPath: answer.to },
      );
    }
  }
  cache = { at: Date.now(), map };
  return map;
}

export async function removedProductMode(): Promise<RemovedProductMode> {
  const row = await prisma.setting.findUnique({ where: { key: REMOVED_PRODUCTS_KEY } });
  return parseRemovedProductMode(row?.value);
}

export function clearRemovedProductsCache() {
  cache = null;
}

/** The answer for the address of an archived product, or null (also when the database is down). */
export async function findRemovedProduct(pathname: string): Promise<Answer | null> {
  try {
    // Cheap pre-check: a product address always contains the product path segment.
    if (!pathname.includes('/p/')) return null;
    return (await loadMap()).get(normalizePath(pathname)) ?? null;
  } catch {
    return null;
  }
}
