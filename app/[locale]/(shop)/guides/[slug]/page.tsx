import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { categoryHref } from '@/components/layout/category-link';
import { LinkChips } from '@/components/catalog/link-chips';
import { ContentBreadcrumbs } from '@/components/guides/content-breadcrumbs';
import { JsonLd } from '@/components/seo/json-ld';
import { ProductCard } from '@/components/shop/product-card';
import { airlinePageSlug, parseAirlinePageSlug } from '@/domain/airline-pages';
import { resolveRelated } from '@/domain/internal-links';
import type { Locale } from '@/domain/money';
import { seoLinks } from '@/domain/seo';
import { articleNode } from '@/domain/structured-data';
import { getPathname } from '@/i18n/navigation';
import { LOCALES, isLocale, type AppLocale } from '@/i18n/routing';
import { categoryIndex, getCategoryTree } from '@/server/catalog/categories';
import {
  getAirlinePage,
  getGuide,
  getGuideProducts,
  type AirlinePageView,
  type GuideView,
} from '@/server/guides';
import { liveLocales, ogBase, pageMeta } from '@/server/seo/meta';
import { getStoreInfo } from '@/server/store-settings';

type Props = { params: Promise<{ locale: string; slug: string }> };

type Resolved =
  | { kind: 'guide'; locale: AppLocale; guide: GuideView }
  | { kind: 'airline'; locale: AppLocale; view: AirlinePageView };

/** A guide by slug, else an airline cabin-baggage page (their slugs share this route). */
async function resolve(localeParam: string, rawSlug: string): Promise<Resolved | null> {
  if (!isLocale(localeParam)) return null;
  const locale: AppLocale = localeParam;
  const slug = decodeURIComponent(rawSlug);
  const guide = await getGuide(locale, slug);
  if (guide) return { kind: 'guide', locale, guide };
  const airline = parseAirlinePageSlug(locale, slug);
  const view = airline ? await getAirlinePage(locale, airline) : null;
  return view ? { kind: 'airline', locale, view } : null;
}

const pathFor = (locale: AppLocale, slug: string) =>
  getPathname({ locale, href: { pathname: '/guides/[slug]', params: { slug } } });

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: l, slug } = await params;
  const r = await resolve(l, slug);
  if (!r) return {};
  const { locale } = r;
  let slugs: Record<AppLocale, string | null>;
  let name: string;
  let override: { title: string | null; description: string | null };
  let excerpt = '';
  if (r.kind === 'guide') {
    slugs = r.guide.slugs;
    name = r.guide.title;
    override = { title: r.guide.seoTitle, description: r.guide.seoDescription };
    excerpt = r.guide.excerpt ?? '';
  } else {
    const t = await getTranslations({ locale, namespace: 'guides.airline' });
    slugs = r.view.slugs;
    name = t('title', { airline: r.view.page.name });
    override = { title: null, description: t('metaDescription', { airline: r.view.page.name }) };
  }
  const paths = Object.fromEntries(
    LOCALES.map((x) => [x, pathFor(x, slugs[x] ?? slugs[locale]!)]),
  ) as Record<AppLocale, string>;
  const translated = Object.fromEntries(LOCALES.map((x) => [x, slugs[x] !== null])) as Record<
    AppLocale,
    boolean
  >;
  const seo = seoLinks(locale, paths, translated);
  const m = await pageMeta({ type: 'guide', locale, vars: { name, excerpt }, override });
  return {
    title: m.metaTitle,
    description: m.description,
    alternates: { canonical: seo.canonical, languages: seo.languages },
    openGraph: {
      ...(await ogBase(locale, liveLocales(translated))),
      type: r.kind === 'guide' ? 'article' : 'website',
      title: m.title,
      description: m.description,
      url: seo.canonical,
    },
    twitter: m.twitter,
    robots: seo.indexable ? undefined : { index: false, follow: true },
  };
}

/** Language switcher targets: the same guide where it exists, else the guides index. */
const switcherHrefs = (slugs: Record<AppLocale, string | null>) =>
  Object.fromEntries(
    LOCALES.map((l) => [
      l,
      slugs[l] ? { pathname: '/guides/[slug]', params: { slug: slugs[l] } } : '/guides',
    ]),
  ) as never;

const BODY_CLASSES =
  'flex flex-col gap-4 text-body [&_a]:text-accent-pine [&_a]:underline [&_h2]:mt-4 [&_h2]:text-h4 [&_h3]:text-h5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6';

export default async function GuidePage({ params }: Props) {
  const { locale: l, slug } = await params;
  const r = await resolve(l, slug);
  if (!r) notFound();
  setRequestLocale(r.locale);
  return r.kind === 'guide' ? (
    <GuideArticle locale={r.locale} guide={r.guide} />
  ) : (
    <AirlineBaggage locale={r.locale} view={r.view} />
  );
}

async function GuideArticle({ locale, guide }: { locale: AppLocale; guide: GuideView }) {
  const t = await getTranslations('guides');
  const store = await getStoreInfo();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const url = `${store.siteUrl}${pathFor(locale, guide.slugs[locale]!)}`;
  const abs = (u: string) => (u.startsWith('http') ? u : `${store.siteUrl}${u}`);
  const [products, tree] = await Promise.all([
    getGuideProducts(guide.relatedProductIds, locale),
    getCategoryTree(locale),
  ]);
  const categories = resolveRelated(guide.relatedCategoryIds, categoryIndex(tree), '');
  const ld = {
    '@context': 'https://schema.org',
    ...articleNode({
      headline: guide.title,
      url,
      description: guide.excerpt ?? undefined,
      image: guide.coverImageUrl ? abs(guide.coverImageUrl) : undefined,
      author: guide.author || store.brandName,
      publishedAt: guide.publishedAt,
      modifiedAt: guide.updatedAt,
      publisher: { name: store.brandName, url: store.siteUrl },
      locale,
    }),
  };
  const home = `${store.siteUrl}${getPathname({ locale, href: '/' })}`.replace(/\/$/, '');
  return (
    <article className="container-shop flex max-w-3xl flex-col gap-6 py-8 md:py-12">
      <JsonLd data={ld} />
      <AlternateLocales hrefs={switcherHrefs(guide.slugs)} />
      <ContentBreadcrumbs
        parents={[{ name: t('title'), href: '/guides' }]}
        current={guide.title}
        schemaItems={[
          { name: t('home'), url: home },
          { name: t('title'), url: `${store.siteUrl}${getPathname({ locale, href: '/guides' })}` },
          { name: guide.title, url },
        ]}
      />
      <header className="flex flex-col gap-2">
        <h1>{guide.title}</h1>
        <p className="text-caption text-text-muted">
          {guide.author ? `${t('by', { author: guide.author })} · ` : ''}
          {t('published', { date: date.format(guide.publishedAt) })}
        </p>
        {guide.excerpt ? <p className="text-body-lg text-text-muted">{guide.excerpt}</p> : null}
      </header>
      {guide.coverImageUrl ? (
        <div className="relative aspect-[16/9] overflow-hidden rounded-lg bg-surface-sand">
          <Image
            src={guide.coverImageUrl}
            alt=""
            fill
            unoptimized
            priority
            sizes="(min-width: 768px) 768px, 100vw"
            className="object-cover"
          />
        </div>
      ) : null}
      <div
        className={BODY_CLASSES}
        data-testid="guide-body"
        dangerouslySetInnerHTML={{ __html: guide.bodyHtml }}
      />
      {products.length ? (
        <section aria-labelledby="guide-products" className="flex flex-col gap-4">
          <h2 id="guide-products" className="text-h4">
            {t('relatedProducts')}
          </h2>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
            {products.map((p) => (
              <li key={p.id}>
                <ProductCard product={p} locale={locale as Locale} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <LinkChips
        id="guide-categories"
        heading={t('relatedCategories')}
        items={categories.map((c) => ({ key: c.id, href: categoryHref(c), label: c.name }))}
      />
    </article>
  );
}

async function AirlineBaggage({ locale, view }: { locale: AppLocale; view: AirlinePageView }) {
  const t = await getTranslations('guides');
  const store = await getStoreInfo();
  const { page } = view;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const title = t('airline.title', { airline: page.name });
  const url = `${store.siteUrl}${pathFor(locale, airlinePageSlug(locale, page.slug))}`;
  const home = `${store.siteUrl}${getPathname({ locale, href: '/' })}`.replace(/\/$/, '');
  return (
    <article className="container-shop flex max-w-3xl flex-col gap-6 py-8 md:py-12">
      <AlternateLocales hrefs={switcherHrefs(view.slugs)} />
      <ContentBreadcrumbs
        parents={[{ name: t('title'), href: '/guides' }]}
        current={title}
        schemaItems={[
          { name: t('home'), url: home },
          { name: t('title'), url: `${store.siteUrl}${getPathname({ locale, href: '/guides' })}` },
          { name: title, url },
        ]}
      />
      <header className="flex flex-col gap-2">
        <h1>{title}</h1>
        <p className="text-text-muted">{t('airline.intro', { airline: page.name })}</p>
      </header>
      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[28rem] text-left text-body-sm" data-testid="airline-sizes">
          <caption className="sr-only">{title}</caption>
          <thead className="bg-surface-sand text-caption text-text-muted uppercase">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                {t('airline.bagType')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('airline.dimensions')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('airline.weight')}
              </th>
            </tr>
          </thead>
          <tbody>
            {page.sizes.map((s) => (
              <tr key={s.bagType} className="border-t border-border-subtle">
                <th scope="row" className="px-4 py-2.5 font-medium">
                  {s.bagType}
                </th>
                <td className="px-4 py-2.5">
                  {t('airline.size', {
                    h: number.format(s.heightCm),
                    w: number.format(s.widthCm),
                    d: number.format(s.depthCm),
                  })}
                </td>
                <td className="px-4 py-2.5">
                  {s.maxWeightKg != null
                    ? t('airline.kg', { kg: number.format(s.maxWeightKg) })
                    : t('airline.noWeight')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-caption text-text-muted" data-testid="airline-updated">
        {t('airline.updated', { date: date.format(page.updatedAt) })} {t('airline.verify')}
      </p>
      {view.suitcases.length ? (
        <section aria-labelledby="airline-fit" className="flex flex-col gap-4">
          <h2 id="airline-fit" className="text-h4">
            {t('airline.fitting', { airline: page.name })}
          </h2>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4" data-testid="airline-fit">
            {view.suitcases.map((p) => (
              <li key={p.id}>
                <ProductCard product={p} locale={locale as Locale} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
