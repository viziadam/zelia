import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Breadcrumbs } from '@/components/catalog/breadcrumbs';
import { LinkChips } from '@/components/catalog/link-chips';
import { categoryHref } from '@/components/layout/category-link';
import { getMoreInCategory } from '@/server/catalog/categories';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { BuyBox } from '@/components/product/buy-box';
import { ProductGallery } from '@/components/product/gallery';
import { RecentlyViewed } from '@/components/product/recently-viewed';
import { VariantSelector } from '@/components/product/variant-selector';
import { VolumeBands } from '@/components/product/volume-bands';
import { Countdown } from '@/components/home/countdown';
import { JsonLd } from '@/components/seo/json-ld';
import { CabinCheck, StockStatus } from '@/components/shop/commerce-bits';
import { ProductCard } from '@/components/shop/product-card';
import { Accordion } from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Price } from '@/components/ui/price';
import { discountPercent, formatMoney, type Locale } from '@/domain/money';
import { baniToDecimalString, formatRatePercent } from '@/domain/vat';
import { Link, getPathname } from '@/i18n/navigation';
import { isLocale, LOCALES, type AppLocale } from '@/i18n/routing';
import { formatShortDate } from '@/lib/format-date';
import { seoLinks } from '@/domain/seo';
import { liveLocales, ogBase, pageMeta } from '@/server/seo/meta';
import { merchantReturnPolicy, shippingDetails } from '@/domain/structured-data';
import { getReturnsInfo, getShippingSummary, getStoreInfo } from '@/server/store-settings';
import { loadVolumeTiers } from '@/server/volume-discount';
import { loadProductReviews } from '@/server/reviews';
import { ProductReviews } from '@/components/reviews/product-reviews';
import { Rating } from '@/components/shop/rating';
import { getCardLabels } from '@/server/catalog/actions';
import { findProductBySlug, getProductView, getRelatedCards } from '@/server/catalog/product';

type Props = { params: Promise<{ locale: string; slug: string }> };

const productPath = (locale: AppLocale, slug: string) =>
  getPathname({ locale, href: { pathname: '/p/[slug]', params: { slug } } });

async function load(localeParam: string, rawSlug: string) {
  if (!isLocale(localeParam)) return null;
  const slug = decodeURIComponent(rawSlug);
  const id = await findProductBySlug(localeParam, slug);
  if (!id) return null;
  const product = await getProductView(localeParam, id);
  return product ? { locale: localeParam, product } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: l, slug } = await params;
  const r = await load(l, slug);
  if (!r) return {};
  const { locale, product: p } = r;
  const seo = seoLinks(
    locale,
    Object.fromEntries(LOCALES.map((x) => [x, productPath(x, p.slugs[x])])) as Record<
      AppLocale,
      string
    >,
    p.translated,
  );
  const m = await pageMeta({
    type: 'product',
    locale,
    vars: {
      name: p.name,
      brand: p.brand,
      category: p.trail.at(-1)?.name ?? '',
      price: formatMoney(p.priceBani, locale),
      excerpt: p.descriptionShort ?? '',
    },
    override: { title: p.seoTitle, description: p.seoDescription },
  });
  return {
    title: m.metaTitle,
    description: m.description,
    alternates: { canonical: seo.canonical, languages: seo.languages },
    robots: seo.indexable ? undefined : { index: false, follow: true },
    openGraph: {
      ...(await ogBase(locale, liveLocales(p.translated))),
      title: m.title,
      description: m.description,
      url: seo.canonical,
      images: p.images[0] ? [{ url: p.images[0].url, alt: p.images[0].alt }] : undefined,
    },
    twitter: m.twitter,
  };
}

const AVAILABILITY = {
  in_stock: 'https://schema.org/InStock',
  limited: 'https://schema.org/LimitedAvailability',
  out_of_stock: 'https://schema.org/OutOfStock',
} as const;

export default async function ProductPage({ params }: Props) {
  const { locale: l, slug } = await params;
  const r = await load(l, slug);
  if (!r) notFound();
  const { locale, product: p } = r;
  setRequestLocale(locale);

  const t = await getTranslations('product');
  const base = (await getStoreInfo()).siteUrl;
  const url = `${base}${productPath(locale, p.slug)}`;
  const related = await getRelatedCards(p.id, p.trail, locale, await getCardLabels(locale));
  const moreLinks = await getMoreInCategory(p.trail, locale);
  const { summary: reviewSummary, reviews } = await loadProductReviews(p.id);
  const pct = p.compareAtBani ? discountPercent(p.compareAtBani, p.priceBani) : 0;

  const price = baniToDecimalString(p.priceBani);
  const [shipping, returns] = await Promise.all([getShippingSummary(), getReturnsInfo(locale)]);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: p.name,
    description: p.descriptionShort ?? p.descriptionLong ?? undefined,
    sku: p.sku,
    mpn: p.manufacturerSku ?? undefined,
    brand: { '@type': 'Brand', name: p.brand },
    image: p.images.map((i) => (i.url.startsWith('http') ? i.url : `${base}${i.url}`)),
    url,
    ...(reviewSummary.count
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: reviewSummary.average,
            reviewCount: reviewSummary.count,
            bestRating: 5,
            worstRating: 1,
          },
          review: reviews.slice(0, 5).map((r) => ({
            '@type': 'Review',
            reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5 },
            author: { '@type': 'Person', name: r.author },
            datePublished: r.createdAt.toISOString().slice(0, 10),
            ...(r.title ? { name: r.title } : {}),
            reviewBody: r.body,
          })),
        }
      : {}),
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'RON',
      price,
      availability: AVAILABILITY[p.stock],
      itemCondition: 'https://schema.org/NewCondition',
      // A running promotion states until when its price holds (Google's sale-price signal).
      ...(p.promotion?.endsAt ? { priceValidUntil: p.promotion.endsAt.slice(0, 10) } : {}),
      ...(shipping ? { shippingDetails: shippingDetails(shipping, p.priceBani) } : {}),
      hasMerchantReturnPolicy: merchantReturnPolicy(returns.costBearer),
      priceSpecification: {
        '@type': 'PriceSpecification',
        price,
        priceCurrency: 'RON',
        valueAddedTaxIncluded: p.vat.priceIncludesVat,
      },
    },
  };

  const stockLabel = {
    in_stock: t('stock.in'),
    limited: t('stock.low'),
    out_of_stock: t('stock.out'),
  }[p.stock];
  const level = { in_stock: 'in', limited: 'low', out_of_stock: 'out' }[p.stock] as
    'in' | 'low' | 'out';
  const vatNote =
    p.vatNoteOverride ?? t(`vat.${p.vat.noteKey}`, { rate: formatRatePercent(p.vat.rateBps) });

  const paragraphs = (p.descriptionLong ?? p.descriptionShort ?? '')
    .split(/\n{2,}/)
    .filter(Boolean);
  const gpsrMissing = !p.gpsr.name && !p.gpsr.address && !p.gpsr.email;

  const accordionItems = [
    {
      id: 'description',
      title: t('sections.description'),
      content: (
        <div className="flex flex-col gap-3">
          {paragraphs.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </div>
      ),
    },
    {
      id: 'specs',
      title: t('sections.specs'),
      content: p.specs.length ? (
        <dl className="divide-y divide-border-subtle">
          {p.specs.map((s) => (
            <div key={s.label} className="grid grid-cols-[1fr_auto] gap-4 py-2">
              <dt className="text-text-muted">{s.label}</dt>
              <dd className="text-right">{s.value}</dd>
            </div>
          ))}
        </dl>
      ) : null,
    },
    {
      id: 'shipping',
      title: t('sections.shipping'),
      content: (
        <div className="flex flex-col gap-2">
          <p>{t('shipping.text')}</p>
          <p className="flex flex-wrap gap-x-4">
            <Link
              href={{ pathname: '/pages/[slug]', params: { slug: 'livrare-si-plata' } }}
              className="underline underline-offset-4"
            >
              {t('shipping.deliveryLink')}
            </Link>
            <Link
              href={{ pathname: '/pages/[slug]', params: { slug: 'retur-si-rambursare' } }}
              className="underline underline-offset-4"
            >
              {t('shipping.returnLink')}
            </Link>
          </p>
        </div>
      ),
    },
    {
      id: 'safety',
      title: t('sections.safety'),
      content: gpsrMissing ? (
        <p className="text-text-muted">{t('safety.missing')}</p>
      ) : (
        <dl className="flex flex-col gap-2">
          {(
            [
              ['manufacturer', p.gpsr.name],
              ['address', p.gpsr.address],
              ['email', p.gpsr.email],
              ['warnings', p.gpsr.warnings],
            ] as const
          ).flatMap(([k, v]) =>
            v
              ? [
                  <div key={k}>
                    <dt className="text-text-muted">{t(`safety.${k}`)}</dt>
                    <dd>{v}</dd>
                  </div>,
                ]
              : [],
          )}
        </dl>
      ),
    },
  ];

  return (
    <>
      <JsonLd data={jsonLd} />
      <AlternateLocales
        hrefs={
          Object.fromEntries(
            LOCALES.map((x) => [x, { pathname: '/p/[slug]', params: { slug: p.slugs[x] } }]),
          ) as never
        }
      />
      <div className="container-shop pt-4 pb-24 md:pb-12 md:pt-6">
        <Breadcrumbs trail={p.trail} locale={locale} leaf={{ name: p.name, url }} />

        <div className="mt-4 grid gap-8 lg:mt-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-12">
          <ProductGallery images={p.images} badge={pct > 0 ? `-${pct}%` : undefined} />

          <div className="flex flex-col gap-5">
            <header className="flex flex-col gap-2">
              <p className="text-eyebrow text-text-muted">{p.brand}</p>
              <h1 className="text-h2">{p.name}</h1>
              <p className="text-caption text-text-muted">{t('code', { sku: p.sku })}</p>
              {reviewSummary.count ? (
                <a
                  href="#reviews"
                  className="inline-flex w-fit items-center gap-2 text-body-sm underline-offset-2 hover:underline"
                >
                  <Rating
                    rating={{ average: reviewSummary.average, count: reviewSummary.count }}
                    size="md"
                    showCount={false}
                  />
                  <span>{t('reviewsLink', { count: reviewSummary.count })}</span>
                </a>
              ) : null}
            </header>

            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-3">
                <Price
                  amount={p.priceBani}
                  compareAt={p.compareAtBani}
                  locale={locale as Locale}
                  size="pdp"
                />
                {pct > 0 ? <Badge variant="sale">-{pct}%</Badge> : null}
                {p.promotion?.badgeText ? (
                  <Badge variant="sale">{p.promotion.badgeText}</Badge>
                ) : null}
              </div>
              {p.promotion?.countdownEndsAt ? (
                <div data-testid="sale-countdown">
                  <Countdown
                    endsAtIso={p.promotion.countdownEndsAt}
                    nowIso={new Date().toISOString()}
                  />
                </div>
              ) : null}
              {p.compareAtBani && p.lowestPriorBani != null ? (
                <p className="text-caption text-text-muted">
                  {t('omnibus', { price: formatMoney(p.lowestPriorBani, locale as Locale) })}
                </p>
              ) : null}
              <p className="text-caption text-text-muted">{vatNote}</p>
              {p.loyaltyEnabled && p.earnPoints > 0 ? (
                <p className="text-body-sm font-medium text-accent-pine" data-testid="earn-points">
                  {t('earnPoints', { points: p.earnPoints })}
                </p>
              ) : null}
            </div>

            <VolumeBands tiers={await loadVolumeTiers()} locale={locale as Locale} />

            <VariantSelector colors={p.colors} sizes={p.sizes} />

            <div className="flex flex-col gap-1.5">
              <StockStatus
                level={level}
                label={stockLabel}
                detail={
                  p.stock === 'limited' ? t('stock.lowDetail', { count: p.available }) : undefined
                }
              />
              <p className="text-body-sm text-text-muted">
                {p.delivery
                  ? p.delivery.from === p.delivery.to
                    ? t('delivery.single', { date: formatShortDate(p.delivery.from, locale) })
                    : t('delivery.range', {
                        from: formatShortDate(p.delivery.from, locale),
                        to: formatShortDate(p.delivery.to, locale),
                      })
                  : t('delivery.unavailable')}
              </p>
            </div>

            <BuyBox
              productId={p.id}
              priceBani={p.priceBani}
              compareAtBani={p.compareAtBani}
              available={p.available}
            />

            {p.cabin ? (
              <CabinCheck
                title={t('cabin.title')}
                rows={p.cabin.map((c) => ({ ...c, yes: t('cabin.yes'), no: t('cabin.no') }))}
                footnote={t('cabin.footnote')}
              />
            ) : null}

            <Accordion
              items={accordionItems}
              defaultOpen={['description', 'specs']}
              headingLevel={2}
            />
          </div>
        </div>
      </div>

      <ProductReviews summary={reviewSummary} reviews={reviews} />

      {related.length ? (
        <section aria-labelledby="related-heading" className="container-shop pb-10">
          <h2 id="related-heading" className="mb-6 text-h3">
            {t('related')}
          </h2>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
            {related.map((c) => (
              <li key={c.id}>
                <ProductCard product={c} locale={locale as Locale} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {moreLinks.length ? (
        <div className="container-shop pb-10">
          <LinkChips
            id="more-in-category"
            heading={t('moreInCategory')}
            items={moreLinks.map((c) => ({ key: c.id, href: categoryHref(c), label: c.name }))}
          />
        </div>
      ) : null}

      <RecentlyViewed currentId={p.id} />
    </>
  );
}
