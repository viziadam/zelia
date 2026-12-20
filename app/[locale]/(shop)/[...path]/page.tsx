import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { CatalogBrowser } from '@/components/catalog/catalog-browser';
import { CategorySeoText } from '@/components/catalog/category-seo-text';
import { ExpandableText } from '@/components/catalog/expandable-text';
import { LinkChips } from '@/components/catalog/link-chips';
import { Pagination } from '@/components/catalog/pagination';
import { ProductGrid } from '@/components/catalog/product-grid';
import { SubcategoryChips } from '@/components/catalog/subcategory-chips';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { categoryHref } from '@/components/layout/category-link';
import { ProductCard } from '@/components/shop/product-card';
import { buttonClasses } from '@/components/ui/button';
import {
  activeFilters,
  emptyQuery,
  parseCatalogQuery,
  serializeCatalogQuery,
} from '@/domain/catalog-query';
import type { Locale } from '@/domain/money';
import { Link, getPathname } from '@/i18n/navigation';
import { isLocale, LOCALES, type AppLocale } from '@/i18n/routing';
import { seoLinks } from '@/domain/seo';
import { getCardLabels } from '@/server/catalog/actions';
import { liveLocales, ogBase, pageMeta } from '@/server/seo/meta';
import { categoryIndex, getCategoryTree, resolveCategoryPath } from '@/server/catalog/categories';
import { resolveRelated } from '@/domain/internal-links';
import { catalogPageSize, getCategoryFacets, getListing } from '@/server/catalog/listing';
import { listingIndexing } from '@/domain/indexing';
import { itemList } from '@/domain/structured-data';
import { JsonLd } from '@/components/seo/json-ld';
import { getStoreInfo } from '@/server/store-settings';

type Props = {
  params: Promise<{ locale: string; path: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function resolve(localeParam: string, rawPath: string[]) {
  if (!isLocale(localeParam)) return null;
  const locale: AppLocale = localeParam;
  const path = rawPath.map((s) => decodeURIComponent(s));
  const resolved = resolveCategoryPath(await getCategoryTree(locale), path);
  return resolved ? { locale, ...resolved } : null;
}

const pathFor = (locale: AppLocale, slugs: string[]) =>
  getPathname({ locale, href: { pathname: '/[...path]', params: { path: slugs } } as never });

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { locale: localeParam, path } = await params;
  const r = await resolve(localeParam, path);
  if (!r) return {};
  const { locale, category } = r;
  const sp = await searchParams;
  const facets = await getCategoryFacets(locale, category.key);
  const query = parseCatalogQuery(
    sp,
    facets.attributes.map((a) => a.param),
  );
  const hasRefinement = activeFilters(query).length > 0 || query.sort !== 'recommended';
  const seo = seoLinks(
    locale,
    Object.fromEntries(LOCALES.map((l) => [l, pathFor(l, category.paths[l])])) as Record<
      AppLocale,
      string
    >,
    category.translated,
  );
  const indexing = listingIndexing({
    page: query.page,
    hasRefinement,
    indexable: seo.indexable,
  });
  const canonical =
    seo.canonical + (indexing.canonicalPage ? `?pagina=${indexing.canonicalPage}` : '');
  const m = await pageMeta({
    type: 'category',
    locale,
    vars: {
      name: category.name,
      category: r.trail.at(-2)?.name ?? '',
      excerpt: category.description ?? '',
    },
    override: { title: category.seoTitle, description: category.seoDescription },
  });
  return {
    title: m.metaTitle,
    description: m.description,
    alternates: { canonical, languages: seo.languages },
    openGraph: {
      ...(await ogBase(locale, liveLocales(category.translated))),
      title: m.title,
      description: m.description,
      url: canonical,
    },
    twitter: m.twitter,
    // Filtered and re-sorted lists are for people, not for the index (the base category is canonical).
    robots: indexing.index ? undefined : { index: false, follow: true },
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { locale: localeParam, path } = await params;
  const r = await resolve(localeParam, path);
  if (!r) notFound();
  const { locale, category, trail } = r;
  setRequestLocale(locale);

  const t = await getTranslations('catalog');
  const facets = await getCategoryFacets(locale, category.key);
  const query = parseCatalogQuery(
    await searchParams,
    facets.attributes.map((a) => a.param),
  );
  const labels = await getCardLabels(locale);
  const listing = await getListing(category, facets, query, locale, labels);
  const parent = trail.length > 1 ? trail[trail.length - 2]! : null;
  const search = serializeCatalogQuery({ ...query, page: 1 });
  const empty = listing.total === 0;
  const pageHref = (n: number) => {
    const base = categoryHref(category) as unknown as { pathname: string; params: unknown };
    const qs = serializeCatalogQuery({ ...query, page: n });
    return { ...base, query: Object.fromEntries(new URLSearchParams(qs)) } as never;
  };
  const popular = empty
    ? (await getListing(category, facets, emptyQuery(), locale, labels, 4)).cards
    : [];

  const related = resolveRelated(
    category.relatedIds,
    categoryIndex(await getCategoryTree(locale)),
    category.id,
  );
  const siteUrl = (await getStoreInfo()).siteUrl;
  const listJsonLd = {
    '@context': 'https://schema.org',
    ...itemList(
      listing.cards.map((c) => ({
        name: c.name,
        url: `${siteUrl}${getPathname({ locale, href: c.href as never })}`,
      })),
      (query.page - 1) * catalogPageSize(),
    ),
  };

  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(
            LOCALES.map((l) => [
              l,
              { pathname: '/[...path]', params: { path: category.paths[l] } },
            ]),
          ) as never
        }
      />
      <div className="container-shop flex flex-col gap-4 pt-4 pb-6 md:pt-6">
        <Breadcrumbs trail={trail} locale={locale} />
        {listing.cards.length ? <JsonLd data={listJsonLd} /> : null}
        <h1>{category.name}</h1>
        {category.description ? <ExpandableText text={category.description} /> : null}
        <SubcategoryChips category={category} parent={parent} />
      </div>

      <CatalogBrowser facets={facets} query={query} total={listing.total}>
        {empty ? (
          <section className="flex flex-col items-center gap-6 py-8 text-center">
            <div>
              <h2 className="text-h3">{t('empty.title')}</h2>
              <p className="mt-2 text-text-muted">{t('empty.text')}</p>
            </div>
            <Link href={categoryHref(category)} className={buttonClasses({ size: 'lg' })}>
              {t('empty.clear')}
            </Link>
            {popular.length ? (
              <div className="w-full text-left">
                <h3 className="mb-4 text-h4">{t('empty.popular')}</h3>
                <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
                  {popular.map((p) => (
                    <li key={p.id}>
                      <ProductCard product={p} locale={locale as Locale} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : (
          <>
            <ProductGrid
              key={`${search}|${listing.page}`}
              cards={listing.cards}
              total={listing.total}
              page={listing.page}
              pageCount={listing.pageCount}
              categoryKey={category.key}
              search={search}
            />
            <Pagination hrefFor={pageHref} page={listing.page} pageCount={listing.pageCount} />
          </>
        )}
      </CatalogBrowser>

      <div className="container-shop flex flex-col gap-8 pb-10">
        <CategorySeoText text={category.bottomText} title={category.name} />
        <LinkChips
          id="related-categories"
          heading={t('relatedCategories')}
          items={related.map((c) => ({ key: c.id, href: categoryHref(c), label: c.name }))}
        />
        <LinkChips
          id="popular-searches"
          heading={t('popularSearches')}
          items={category.popularSearches.map((q) => ({
            key: q,
            href: { pathname: '/search', query: { q } } as never,
            label: q,
          }))}
        />
      </div>
    </>
  );
}
