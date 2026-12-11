'use server';

import { getTranslations } from 'next-intl/server';
import type { ProductCardData } from '@/components/shop/product-card';
import { parseCatalogQuery } from '@/domain/catalog-query';
import { isLocale } from '@/i18n/routing';
import { getCategoryTree, findTrailByKey } from './categories';
import { getSuggestions, type Suggestions } from './search';
import { getListing, getCategoryFacets, loadCards, type CardLabels } from './listing';

export type LoadMoreInput = { locale: string; categoryKey: string; search: string; page: number };
export type LoadMoreResult = { cards: ProductCardData[]; page: number; pageCount: number } | null;

export async function getCardLabels(locale: 'ro' | 'hu' | 'en'): Promise<CardLabels> {
  const t = await getTranslations({ locale, namespace: 'catalog.card' });
  return {
    discount: (percent) => t('discount', { percent }),
    isNew: t('new'),
    limitedStock: t('limitedStock'),
  };
}

/** "Load more" for the category grid: the same query, another page. Read-only and public. */
export async function loadMoreProducts(input: LoadMoreInput): Promise<LoadMoreResult> {
  if (!isLocale(input.locale) || typeof input.categoryKey !== 'string') return null;
  const locale = input.locale;
  const trail = findTrailByKey(await getCategoryTree(locale), input.categoryKey);
  const category = trail?.at(-1);
  if (!trail || !category) return null;
  const facets = await getCategoryFacets(locale, category.key);
  const raw = Object.fromEntries(new URLSearchParams(input.search.slice(0, 1000)));
  const query = parseCatalogQuery(
    raw,
    facets.attributes.map((a) => a.param),
  );
  query.page = Math.max(1, Math.trunc(Number(input.page)) || 1);
  const listing = await getListing(category, facets, query, locale, await getCardLabels(locale));
  return { cards: listing.cards, page: listing.page, pageCount: listing.pageCount };
}

/** Cards for "recently viewed" (ids come from the visitor's browser; unknown or inactive ones are skipped). */
export async function loadCardsByIds(locale: string, ids: string[]): Promise<ProductCardData[]> {
  if (!isLocale(locale) || !Array.isArray(ids)) return [];
  const clean = ids
    .filter((i): i is string => typeof i === 'string' && /^[a-z0-9]{10,40}$/i.test(i))
    .slice(0, 8);
  const cards = await loadCards(clean, locale, await getCardLabels(locale));
  return clean.flatMap((id) => cards.filter((c) => c.id === id));
}

/** Instant suggestions for the header search box (public, read-only; the input is bounded). */
export async function suggestSearch(locale: string, q: string): Promise<Suggestions> {
  if (!isLocale(locale) || typeof q !== 'string') return { products: [], categories: [] };
  return getSuggestions(q.slice(0, 80), locale);
}
