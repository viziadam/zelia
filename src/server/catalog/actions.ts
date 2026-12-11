'use server';

import { getTranslations } from 'next-intl/server';
import type { ProductCardData } from '@/components/shop/product-card';
import { parseCatalogQuery } from '@/domain/catalog-query';
import { isLocale } from '@/i18n/routing';
import { getCategoryTree, findTrailByKey } from './categories';
import { getListing, getCategoryFacets, type CardLabels } from './listing';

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
