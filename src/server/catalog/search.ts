import { Prisma } from '@/generated/prisma/client';
import {
  normalizeSearchText,
  parseSearchInput,
  rankByRelevance,
  type ScoredCandidate,
} from '@/domain/search';
import type { ProductCardData } from '@/components/shop/product-card';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { getCategoryTree, descendantIds, type CategoryView } from './categories';
import { catalogPageSize, loadCards, type CardLabels } from './listing';
import { buildListing, pageSlice, type ListingCandidate } from '@/domain/catalog-listing';
import type { Sort } from '@/domain/catalog-query';

/** Minimum trigram similarity between a typed word and a product word to count as a typo match. */
const TYPO_SIMILARITY = 0.35;
const TYPO_MIN_LENGTH = 4;
/** Hard cap on rows considered for one query. */
const MAX_MATCHES = 500;

type Row = {
  id: string;
  group_id: string | null;
  price_bani: number;
  published_at: Date;
  available: number;
  name: string;
  score: number;
};

/**
 * Products matching every typed word, accent-insensitively (`unaccent(lower(...))`), in the current
 * language with a Romanian fallback (the Romanian name is always searchable too). A word matches as a substring of the name, brand, SKU or short
 * description, or – for words of 4+ letters – as a near-typo of a name/brand word (pg_trgm).
 */
export async function searchProducts(
  raw: string,
  locale: AppLocale,
  categoryIds: string[] | null = null,
): Promise<(ScoredCandidate & { priceBani: number })[]> {
  const { text, tokens } = parseSearchInput(raw);
  if (!tokens.length) return [];

  const conds = tokens.map((t) => {
    const like = `%${t}%`;
    return Prisma.sql`(
      d.n LIKE ${like} OR d.b LIKE ${like} OR d.s LIKE ${like} OR d.descr LIKE ${like}
      OR (length(${t}) >= ${TYPO_MIN_LENGTH} AND EXISTS (
        SELECT 1 FROM unnest(string_to_array(d.n || ' ' || d.b, ' ')) AS w
        WHERE similarity(w, ${t}) >= ${TYPO_SIMILARITY}))
    )`;
  });
  const scores = tokens.map((t) => {
    const like = `%${t}%`;
    return Prisma.sql`(CASE
      WHEN d.n LIKE ${t + '%'} THEN 4
      WHEN d.n LIKE ${'% ' + t + '%'} THEN 3
      WHEN d.n LIKE ${like} OR d.b LIKE ${like} OR d.s LIKE ${like} THEN 2
      WHEN d.descr LIKE ${like} THEN 1
      ELSE 0.5 END)`;
  });
  const categoryFilter = categoryIds
    ? Prisma.sql`AND p.id IN (SELECT "productId" FROM "ProductCategory" WHERE "categoryId" IN (${Prisma.join(categoryIds)}))`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<Row[]>`
    WITH d AS (
      SELECT p.id,
             p."variantGroupId" AS group_id,
             p."priceBani" AS price_bani,
             COALESCE(p."publishedAt", p."createdAt") AS published_at,
             GREATEST(p."supplierStock" - p."stockBuffer", 0) AS available,
             COALESCE(tl.name, tr.name) AS name,
             unaccent(lower(COALESCE(tl.name, '') || ' ' || COALESCE(tr.name, ''))) AS n,
             unaccent(lower(p.brand)) AS b,
             unaccent(lower(p.sku || ' ' || COALESCE(p."manufacturerSku", ''))) AS s,
             unaccent(lower(COALESCE(tl."descriptionShort", tr."descriptionShort", ''))) AS descr
      FROM "Product" p
      LEFT JOIN "ProductTranslation" tl ON tl."productId" = p.id AND tl.locale = ${locale}::"Locale"
      LEFT JOIN "ProductTranslation" tr ON tr."productId" = p.id AND tr.locale = 'ro'
      WHERE p.status = 'ACTIVE' AND COALESCE(tl.name, tr.name) IS NOT NULL ${categoryFilter}
    )
    SELECT d.id, d.group_id, d.price_bani, d.published_at, d.available, d.name,
           (${Prisma.join(scores, ' + ')}
            + CASE WHEN d.n LIKE ${'%' + text + '%'} THEN 2 ELSE 0 END)::float8 AS score
    FROM d
    WHERE ${Prisma.join(conds, ' AND ')}
    ORDER BY score DESC
    LIMIT ${MAX_MATCHES}`;

  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    priceBani: Number(r.price_bani),
    publishedAt: r.published_at.getTime(),
    available: Number(r.available),
    name: r.name,
    score: Number(r.score),
  }));
}

export type SearchResults = {
  cards: ProductCardData[];
  total: number;
  page: number;
  pageCount: number;
  /** Categories (one level under the roots) that hold matches, with the number of matching cards. */
  categories: { key: string; name: string; count: number }[];
};

/** Category counts for the matches: each product counts for its categories and their ancestors. */
function categoryChips(
  tree: CategoryView[],
  perProduct: Map<string, string[]>,
  cardIds: string[],
): SearchResults['categories'] {
  const total = (node: CategoryView): number => {
    // A product in a descendant counts for the node; count distinct products.
    const ids = new Set(descendantIds(node));
    return cardIds.filter((id) => (perProduct.get(id) ?? []).some((c) => ids.has(c))).length;
  };
  const level2 = tree.flatMap((r) => r.children);
  const pick = (nodes: CategoryView[]) =>
    nodes
      .map((n) => ({ key: n.key, name: n.name, count: total(n) }))
      .filter((n) => n.count > 0)
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'))
      .slice(0, 8);
  const chips = pick(level2);
  return chips.length ? chips : pick(tree);
}

/** Search results page: relevance by default, or one of the catalogue sorts; optional category filter. */
export async function getSearchResults(args: {
  q: string;
  locale: AppLocale;
  sort: Sort;
  page: number;
  categoryKey: string | null;
  labels: CardLabels;
  pageSize?: number;
}): Promise<SearchResults> {
  const { q, locale, sort, page, categoryKey, labels, pageSize = catalogPageSize() } = args;
  const tree = await getCategoryTree(locale);
  const find = (nodes: CategoryView[]): CategoryView | null => {
    for (const n of nodes) {
      if (n.key === categoryKey) return n;
      const hit = find(n.children);
      if (hit) return hit;
    }
    return null;
  };
  const category = categoryKey ? find(tree) : null;

  // Chips reflect the whole result set, so they are computed without the category filter.
  const all = await searchProducts(q, locale, null);
  const scoped = category ? await searchProducts(q, locale, descendantIds(category)) : all;

  const ranked = rankByRelevance(all);
  const links = all.length
    ? await prisma.productCategory.findMany({
        where: { productId: { in: all.map((a) => a.id) } },
        select: { productId: true, categoryId: true },
      })
    : [];
  const perProduct = new Map<string, string[]>();
  for (const l of links)
    perProduct.set(l.productId, [...(perProduct.get(l.productId) ?? []), l.categoryId]);
  const categories = categoryChips(
    tree,
    perProduct,
    ranked.map((r) => r.id),
  );

  const order =
    sort === 'recommended'
      ? rankByRelevance(scoped)
      : buildListing(
          scoped.map((s): ListingCandidate => ({
            id: s.id,
            groupId: s.groupId,
            priceBani: s.priceBani,
            publishedAt: s.publishedAt,
            name: s.name,
            available: s.available,
            rating: null,
          })),
          sort,
        );
  const slice = pageSlice(order.length, page, pageSize);
  const ids = order.slice(slice.offset, slice.offset + slice.limit).map((c) => c.id);
  const cards = await loadCards(ids, locale, labels);
  return { cards, total: order.length, page: slice.page, pageCount: slice.pageCount, categories };
}

export type Suggestions = {
  products: {
    id: string;
    name: string;
    brand: string;
    priceBani: number;
    href: { pathname: '/p/[slug]'; params: { slug: string } };
    imageUrl: string | null;
  }[];
  categories: { key: string; name: string; path: string[] }[];
};

/** Instant suggestions for the header box: a few products and matching categories. */
export async function getSuggestions(raw: string, locale: AppLocale): Promise<Suggestions> {
  const { tokens } = parseSearchInput(raw);
  if (!tokens.length) return { products: [], categories: [] };
  const ranked = rankByRelevance(await searchProducts(raw, locale)).slice(0, 5);
  const rows = ranked.length
    ? await prisma.product.findMany({
        where: { id: { in: ranked.map((r) => r.id) } },
        select: {
          id: true,
          brand: true,
          priceBani: true,
          translations: {
            where: { locale: { in: [locale, 'ro'] } },
            select: { locale: true, name: true, slug: true },
          },
          images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } },
        },
      })
    : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const products = ranked.flatMap((r) => {
    const row = byId.get(r.id);
    const t =
      row?.translations.find((x) => x.locale === locale) ??
      row?.translations.find((x) => x.locale === 'ro');
    if (!row || !t) return [];
    return [
      {
        id: row.id,
        name: t.name,
        brand: row.brand,
        priceBani: row.priceBani,
        href: { pathname: '/p/[slug]' as const, params: { slug: t.slug } },
        imageUrl: row.images[0]?.url ?? null,
      },
    ];
  });

  const flat = (nodes: CategoryView[]): CategoryView[] =>
    nodes.flatMap((n) => [n, ...flat(n.children)]);
  const categories = flat(await getCategoryTree(locale))
    .filter((c) => {
      const name = normalizeSearchText(c.name);
      return tokens.every((t) => name.includes(t));
    })
    .slice(0, 3)
    .map((c) => ({ key: c.key, name: c.name, path: c.path }));
  return { products, categories };
}
