import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { CookieSettingsButton } from '@/components/legal/cookie-settings-button';
import { WithdrawalForm } from '@/components/legal/withdrawal-form';
import { buttonClasses } from '@/components/ui/button';
import { LOCALES, isLocale, type AppLocale } from '@/i18n/routing';
import { seoLinks } from '@/domain/seo';
import { getPathname } from '@/i18n/navigation';
import { getStaticPage } from '@/server/legal/pages';
import { ogBase, pageMeta } from '@/server/seo/meta';
import { getReturnsInfo, getStoreInfo } from '@/server/store-settings';

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const page = await getStaticPage(locale, decodeURIComponent(slug));
  if (!page) return {};
  const paths = Object.fromEntries(
    LOCALES.map((l) => [
      l,
      getPathname({
        locale: l,
        href: { pathname: '/pages/[slug]', params: { slug: page.slugs[l] } },
      }),
    ]),
  ) as Record<AppLocale, string>;
  const seo = seoLinks(locale, paths, { ro: true, hu: true, en: true });
  const m = await pageMeta({
    type: 'page',
    locale,
    vars: { name: page.title },
    override: { title: page.seoTitle, description: page.seoDescription },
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

export default async function StaticPage({ params }: Props) {
  const { locale: localeParam, slug } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale: AppLocale = localeParam;
  setRequestLocale(locale);
  const page = await getStaticPage(locale, decodeURIComponent(slug));
  if (!page) notFound();
  const t = await getTranslations('pages');
  const store = await getStoreInfo();
  const showReturns = page.key === 'withdrawal' || page.key === 'returns';
  const returns = showReturns ? await getReturnsInfo(locale) : null;
  const tw = showReturns ? await getTranslations('withdrawal') : null;
  const notSet = t('notSet');
  const rows: [string, string][] =
    page.key === 'contact'
      ? [
          [t('name'), store.seller.name || notSet],
          [t('address'), store.seller.address || notSet],
          [t('taxId'), store.seller.taxId || notSet],
          ...(store.seller.vatId ? ([[t('vatId'), store.seller.vatId]] as [string, string][]) : []),
          ...(store.seller.exId ? ([[t('exId'), store.seller.exId]] as [string, string][]) : []),
          [t('contactEmail'), store.contactEmail || notSet],
          [t('contactPhone'), store.contactPhone || notSet],
        ]
      : [];

  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(
            LOCALES.map((l) => [l, { pathname: '/pages/[slug]', params: { slug: page.slugs[l] } }]),
          ) as never
        }
      />
      <article className="container-shop flex max-w-3xl flex-col gap-6 py-10 md:py-16">
        <h1>{page.title}</h1>
        {locale !== 'ro' ? (
          <p className="text-body-sm text-text-muted italic" data-testid="ro-prevails">
            {t('romanianPrevails')}
          </p>
        ) : null}
        <div
          className="flex flex-col gap-4 text-body [&_a]:text-accent-pine [&_a]:underline [&_h2]:mt-4 [&_h2]:text-h4 [&_h3]:text-h5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
          data-testid="page-body"
          dangerouslySetInnerHTML={{ __html: page.bodyHtml }}
        />
        {rows.length ? (
          <section aria-labelledby="seller-title" className="flex flex-col gap-2">
            <h2 id="seller-title" className="text-h4">
              {t('sellerTitle')}
            </h2>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-body-sm">
              {rows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-text-muted">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
        {returns && tw ? (
          <section
            aria-labelledby="returns-info-title"
            className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface-sand p-5"
            data-testid="returns-info"
          >
            <h2 id="returns-info-title" className="text-h4">
              {tw('infoTitle')}
            </h2>
            <p className="text-body-sm">{tw('periodNote')}</p>
            {returns.address ? (
              <div>
                <h3 className="text-body font-semibold">{tw('returnTitle')}</h3>
                <p className="text-body-sm whitespace-pre-line" data-testid="return-address">
                  {returns.address}
                </p>
              </div>
            ) : null}
            <div>
              <h3 className="text-body font-semibold">{tw('instructionsTitle')}</h3>
              <p className="text-body-sm whitespace-pre-line">
                {returns.instructions || tw('defaultInstructions')}
              </p>
            </div>
            <p className="text-body-sm" data-testid="return-cost">
              {returns.costBearer === 'SELLER'
                ? tw('costSeller', { brand: store.brandName })
                : tw('costCustomer')}
            </p>
          </section>
        ) : null}
        {page.key === 'cookies' ? (
          <div>
            <CookieSettingsButton className={buttonClasses({ variant: 'secondary', size: 'md' })} />
          </div>
        ) : null}
        {page.key === 'withdrawal' ? (
          <WithdrawalForm downloadHref={`/api/withdrawal-form?locale=${locale}`} />
        ) : null}
      </article>
    </>
  );
}
