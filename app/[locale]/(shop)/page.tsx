import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Hero } from '@/components/home/hero';
import {
  CategoryTiles,
  NewsletterBlock,
  ProductRow,
  TravelGuide,
  UspBar,
} from '@/components/home/sections';
import type { Locale } from '@/domain/money';
import { JsonLd } from '@/components/seo/json-ld';
import { seoLinks } from '@/domain/seo';
import { getPathname } from '@/i18n/navigation';
import { isLocale, LOCALES, type AppLocale } from '@/i18n/routing';
import { ogBase, pageMeta } from '@/server/seo/meta';
import { organizationNode } from '@/domain/structured-data';
import { getPresence, getStoreInfo } from '@/server/store-settings';
import type { Metadata } from 'next';
import { getCardLabels } from '@/server/catalog/actions';
import { loadHome } from '@/server/home';
import { notFound } from 'next/navigation';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const paths = Object.fromEntries(
    LOCALES.map((l) => [l, getPathname({ locale: l, href: '/' })]),
  ) as Record<AppLocale, string>;
  const seo = seoLinks(locale, paths, { ro: true, hu: true, en: true });
  const m = await pageMeta({ type: 'home', locale, vars: {} });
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

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const now = new Date();
  const blocks = await loadHome(locale, await getCardLabels(locale), now);
  const heroSeen = blocks.some((b) => b.type === 'hero');
  const store = await getStoreInfo();
  const presence = await getPresence();
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@graph': [
            organizationNode({
              name: store.brandName,
              url: store.siteUrl,
              logoUrl: presence.logoUrl,
              sameAs: presence.sameAs,
              email: store.contactEmail,
              phone: store.contactPhone,
            }),
            { '@type': 'WebSite', name: store.brandName, url: store.siteUrl, inLanguage: locale },
          ],
        }}
      />
      {blocks.map((b) => {
        switch (b.type) {
          case 'hero':
            return <Hero key={b.id} slides={b.slides} secondary={b.secondary} />;
          case 'category_tiles':
            return <CategoryTiles key={b.id} block={b} />;
          case 'new_products':
          case 'promotions':
            return (
              <ProductRow
                key={b.id}
                block={b}
                locale={locale as Locale}
                nowIso={now.toISOString()}
              />
            );
          case 'travel_guide':
            return <TravelGuide key={b.id} block={b} />;
          case 'usp':
            return <UspBar key={b.id} block={b} />;
          case 'newsletter':
            return <NewsletterBlock key={b.id} block={b} />;
          default:
            return null;
        }
      })}
      {heroSeen ? null : (
        <h1 className="sr-only">
          {(await getTranslations('meta'))('title', {
            brand: process.env.BRAND_NAME || '{{BRAND}}',
          })}
        </h1>
      )}
    </>
  );
}
