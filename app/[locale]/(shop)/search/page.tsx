import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Pagination } from '@/components/catalog/pagination';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { ProductCard } from '@/components/shop/product-card';
import { SearchSortSelect } from '@/components/search/sort-select';
import { buttonClasses } from '@/components/ui/button';
import { chipClasses } from '@/components/ui/chip';
import { parseCatalogQuery, PARAM, SORT_URL_VALUE, type Sort } from '@/domain/catalog-query';
import type { Locale } from '@/domain/money';
import { parseSearchInput } from '@/domain/search';
import { Link } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { getCardLabels } from '@/server/catalog/actions';
import { getListing, getCategoryFacets } from '@/server/catalog/listing';
import { getCategoryTree } from '@/server/catalog/categories';
import { getSearchResults } from '@/server/catalog/search';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** The typed query, trimmed and bounded (what we show back and what we search for). */
const cleanQuery = (v: string | string[] | undefined) => (first(v) ?? '').trim().slice(0, 80);

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale: l } = await params;
  if (!isLocale(l)) return {};
  const t = await getTranslations({ locale: l, namespace: 'search' });
  const q = cleanQuery((await searchParams).q);
  return {
    title: q ? t('metaTitle', { query: q }) : t('metaTitleEmpty'),
    // Result pages are for people; the catalogue itself is what we want indexed.
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({ params, searchParams }: Props) {
  const { locale: l } = await params;
  if (!isLocale(l)) return null;
  const locale = l;
  setRequestLocale(locale);
  const t = await getTranslations('search');
  const sp = await searchParams;
  const q = cleanQuery(sp.q);
  const parsed = parseCatalogQuery(sp);
  const sort: Sort = parsed.sort === 'rating' ? 'recommended' : parsed.sort;
  const categoryKey = first(sp.categorie)?.slice(0, 60) ?? null;
  const hasQuery = parseSearchInput(q).tokens.length > 0;
  const labels = await getCardLabels(locale);
  const wishlist = (await getTranslations('catalog.card'))('wishlist');

  const results = hasQuery
    ? await getSearchResults({ q, locale, sort, page: parsed.page, categoryKey, labels })
    : null;

  const hrefFor = (page: number, category: string | null = categoryKey) => {
    const query: Record<string, string> = { q };
    if (category) query.categorie = category;
    if (sort !== 'recommended') query[PARAM.sort] = SORT_URL_VALUE[sort];
    if (page > 1) query[PARAM.page] = String(page);
    return { pathname: '/search' as const, query };
  };

  // "Popular" fallback for empty results: the newest of the whole catalogue.
  let popular: Awaited<ReturnType<typeof getListing>>['cards'] = [];
  if (hasQuery && results?.total === 0) {
    const roots = await getCategoryTree(locale);
    const root = roots[0];
    if (root) {
      const facets = await getCategoryFacets(locale, root.key);
      popular = (await getListing(root, facets, parseCatalogQuery({}), locale, labels, 4)).cards;
    }
  }

  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(
            LOCALES.map((x) => [x, { pathname: '/search', query: q ? { q } : {} }]),
          ) as never
        }
      />
      <div className="container-shop flex flex-col gap-4 pt-4 pb-10 md:pt-6">
        <h1>{hasQuery ? t('title', { query: q }) : t('titleEmpty')}</h1>

        {!hasQuery ? (
          <p className="text-text-muted">{t('promptText')}</p>
        ) : results && results.total > 0 ? (
          <>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <p role="status" className="text-body-sm text-text-muted">
                {t('count', { count: results.total })}
              </p>
              <SearchSortSelect q={q} category={categoryKey} sort={sort} />
            </div>
            {results.categories.length > 1 || categoryKey ? (
              <nav aria-label={t('categoriesLabel')}>
                <ul className="flex flex-wrap gap-2">
                  <li>
                    <Link
                      href={hrefFor(1, null)}
                      aria-current={categoryKey ? undefined : 'true'}
                      className={chipClasses(!categoryKey)}
                    >
                      {t('allCategories')}
                    </Link>
                  </li>
                  {results.categories.map((c) => (
                    <li key={c.key}>
                      <Link
                        href={hrefFor(1, c.key)}
                        aria-current={categoryKey === c.key ? 'true' : undefined}
                        className={chipClasses(categoryKey === c.key)}
                      >
                        {c.name} <span className="tabular-nums opacity-70">({c.count})</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
            <ul className="grid grid-cols-2 gap-x-3 gap-y-8 md:gap-x-4 lg:grid-cols-4">
              {results.cards.map((p, i) => (
                <li key={p.id}>
                  <ProductCard
                    product={p}
                    locale={locale as Locale}
                    wishlistLabel={wishlist}
                    priority={i < 4}
                  />
                </li>
              ))}
            </ul>
            <Pagination
              hrefFor={(n) => hrefFor(n)}
              page={results.page}
              pageCount={results.pageCount}
            />
          </>
        ) : (
          <section className="flex flex-col items-center gap-6 py-8 text-center">
            <div>
              <h2 className="text-h3">{t('empty.title', { query: q })}</h2>
              <p className="mt-2 text-text-muted">{t('empty.text')}</p>
            </div>
            <Link href="/" className={buttonClasses({ size: 'lg' })}>
              {t('empty.home')}
            </Link>
            {popular.length ? (
              <div className="w-full text-left">
                <h3 className={cn('mb-4 text-h4')}>{t('empty.popular')}</h3>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
                  {popular.map((p) => (
                    <li key={p.id}>
                      <ProductCard product={p} locale={locale as Locale} wishlistLabel={wishlist} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        )}
      </div>
    </>
  );
}
