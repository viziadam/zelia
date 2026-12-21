import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cookies } from 'next/headers';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';
import { CookieBanner } from '@/components/layout/cookie-banner';
import { Tracking } from '@/components/legal/tracking';
import { AttributionCapture } from '@/components/layout/attribution-capture';
import { RumReporter } from '@/components/layout/rum-reporter';
import { LocaleSuggestion } from '@/components/layout/locale-suggestion';
import { SiteFooter } from '@/components/layout/site-footer';
import { SiteHeader } from '@/components/layout/site-header';
import { Topbar } from '@/components/layout/topbar';
import { loadTopbarTexts } from '@/server/topbar';
import { RootHtml } from '@/components/root-html';
import { readConsentFromCookieString } from '@/lib/consent';
import { routing } from '@/i18n/routing';
import { OG_LOCALE } from '@/server/seo/meta';
import {
  getFreeShippingThresholdBani,
  getStoreInfo,
  getTrackingIds,
} from '@/server/store-settings';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'meta' });
  const { siteUrl, brandName } = await getStoreInfo();
  return {
    metadataBase: new URL(siteUrl),
    title: { default: t('title', { brand: brandName }), template: `%s | ${brandName}` },
    description: t('description'),
    openGraph: { type: 'website', siteName: brandName, locale: OG_LOCALE[locale] },
    twitter: { card: 'summary_large_image' },
  };
}

// Only the namespaces client components need are sent to the browser.
const CLIENT_NAMESPACES = [
  'header',
  'nav',
  'menu',
  'language',
  'localeSuggestion',
  'cookie',
  'common',
  'catalog',
  'product',
  'home',
  'search',
  'cart',
  'checkout',
  'payment',
  'account',
  'withdrawal',
  'newsletter',
  'reviews',
] as const;

// Every storefront page reads the database (and the consent cookie) per request. Not prerendering them keeps
// `next build` independent of a database: the Docker image build has none. (S4.5 may bring ISR back with
// `generateStaticParams() { return [] }`, which also needs no build-time data.)
export const dynamic = 'force-dynamic';

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const messages = await getMessages();
  const clientMessages = Object.fromEntries(
    CLIENT_NAMESPACES.map((ns) => [ns, (messages as Record<string, unknown>)[ns]]),
  );
  const tTop = await getTranslations('topbar');
  const tc = await getTranslations('common');
  const threshold = Math.round((await getFreeShippingThresholdBani()) / 100);
  const tracking = await getTrackingIds();
  // The banner is rendered into the first HTML for visitors who have not decided yet (not after hydration).
  const consentDecided = readConsentFromCookieString((await cookies()).toString()) !== null;
  // Lines edited in the admin win; without any, the built-in defaults stay.
  const customTopbar = await loadTopbarTexts(locale);
  const topbarMessages = customTopbar.length
    ? customTopbar
    : [tTop('freeShipping', { threshold }), tTop('returns')];

  return (
    <RootHtml lang={locale}>
      <NextIntlClientProvider locale={locale} messages={clientMessages}>
        <a
          href="#content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
        >
          {tc('skipToContent')}
        </a>
        {/* Before the top bar: it overlays that bar (position absolute at the very top). */}
        <LocaleSuggestion />
        <Topbar messages={topbarMessages} label={tTop('region')} />
        <SiteHeader />
        <main id="content">{children}</main>
        <SiteFooter />
        <CookieBanner initialDecided={consentDecided} />
        <AttributionCapture />
        <RumReporter />
        <Tracking ga4Id={tracking.ga4Id} metaPixelId={tracking.metaPixelId} />
      </NextIntlClientProvider>
    </RootHtml>
  );
}
