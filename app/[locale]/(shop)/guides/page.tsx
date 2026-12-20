import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ContentBreadcrumbs } from '@/components/guides/content-breadcrumbs';
import { seoLinks } from '@/domain/seo';
import { airlinePageSlug } from '@/domain/airline-pages';
import { Link, getPathname } from '@/i18n/navigation';
import { LOCALES, isLocale, type AppLocale } from '@/i18n/routing';
import { listAirlinePages, listGuides } from '@/server/guides';
import { ogBase, pageMeta } from '@/server/seo/meta';
import { getStoreInfo } from '@/server/store-settings';

type Props = { params: Promise<{ locale: string }> };

const indexPaths = () =>
  Object.fromEntries(
    LOCALES.map((l) => [l, getPathname({ locale: l, href: '/guides' })]),
  ) as Record<AppLocale, string>;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'guides' });
  const seo = seoLinks(locale, indexPaths(), { ro: true, hu: true, en: true });
  const m = await pageMeta({
    type: 'page',
    locale,
    vars: { name: t('title') },
    override: { title: null, description: t('metaDescription') },
  });
  return {
    title: m.metaTitle,
    description: m.description,
    alternates: { canonical: seo.canonical, languages: seo.languages },
    openGraph: {
      ...(await ogBase(locale, [...LOCALES])),
      title: m.title,
      description: m.description,
      url: seo.canonical,
    },
    twitter: m.twitter,
  };
}

export default async function GuidesIndex({ params }: Props) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: AppLocale = localeParam;
  setRequestLocale(locale);
  const t = await getTranslations('guides');
  const [guides, airlines, store] = await Promise.all([
    listGuides(locale),
    listAirlinePages(),
    getStoreInfo(),
  ]);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  const home = `${store.siteUrl}${getPathname({ locale, href: '/' })}`.replace(/\/$/, '');
  return (
    <div className="container-shop flex max-w-4xl flex-col gap-8 py-8 md:py-12">
      <ContentBreadcrumbs
        parents={[]}
        current={t('title')}
        schemaItems={[
          { name: t('home'), url: home },
          { name: t('title'), url: `${store.siteUrl}${getPathname({ locale, href: '/guides' })}` },
        ]}
      />
      <header className="flex flex-col gap-2">
        <h1>{t('title')}</h1>
        <p className="text-text-muted">{t('intro')}</p>
      </header>
      {guides.length === 0 && airlines.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : null}
      {guides.length ? (
        <ul className="flex flex-col gap-6">
          {guides.map((g) => (
            <li key={g.slug} className="flex flex-col gap-1">
              <h2 className="text-h4">
                <Link
                  href={{ pathname: '/guides/[slug]', params: { slug: g.slug } }}
                  className="hover:underline"
                >
                  {g.title}
                </Link>
              </h2>
              <p className="text-caption text-text-muted">{date.format(g.publishedAt)}</p>
              {g.excerpt ? <p className="text-body-sm text-text-muted">{g.excerpt}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {airlines.length ? (
        <section aria-labelledby="airlines-heading" className="flex flex-col gap-3">
          <h2 id="airlines-heading" className="text-h4">
            {t('airline.listTitle')}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {airlines.map((a) => (
              <li key={a.slug}>
                <Link
                  href={{
                    pathname: '/guides/[slug]',
                    params: { slug: airlinePageSlug(locale, a.slug) },
                  }}
                  className="inline-flex h-8 items-center rounded-pill border border-border-subtle bg-surface px-3.5 text-body-sm hover:border-border-control"
                >
                  {a.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
