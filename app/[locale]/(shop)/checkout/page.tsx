import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { listAddresses } from '@/server/account/customer';
import { getCurrentCustomer } from '@/server/customer-auth';
import { CheckoutForm } from '@/components/checkout/checkout-form';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { formatRatePercent } from '@/domain/vat';
import { redirect } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { CART_COOKIE, getCartView, isCartToken } from '@/server/cart/cart';
import { getCheckoutOptions } from '@/server/checkout/options';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'checkout' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function CheckoutPage({ params }: Props) {
  const { locale: l } = await params;
  if (!isLocale(l)) return null;
  const locale = l;
  setRequestLocale(locale);
  const t = await getTranslations('checkout');
  const tv = await getTranslations('product.vat');
  const token = (await cookies()).get(CART_COOKIE)?.value;
  const cart = await getCartView(isCartToken(token) ? token : null, locale);
  // Nothing to buy, or something in the cart needs fixing first: back to the cart.
  if (!cart || cart.totals.itemCount === 0 || cart.totals.hasIssues)
    redirect({ href: '/cart', locale });

  const { shippingOptions, paymentOptions } = await getCheckoutOptions(locale);
  // A signed-in customer gets name, phone and the default address filled in.
  const customer = await getCurrentCustomer();
  const address = customer ? (await listAddresses(customer.id))[0] : undefined;
  const initial = customer
    ? {
        email: customer.email,
        firstName: address?.firstName ?? customer.firstName ?? '',
        lastName: address?.lastName ?? customer.lastName ?? '',
        phone: address?.phone ?? customer.phone ?? '',
        county: address?.county ?? '',
        city: address?.city ?? '',
        street: address?.street ?? '',
        details: address?.details ?? '',
        postalCode: address?.postalCode ?? '',
        newsletter: customer.newsletterOptIn,
      }
    : undefined;
  const { vat } = cart!;
  const vatNote =
    cart!.vatNoteOverride ?? tv(vat.noteKey, { rate: formatRatePercent(vat.rateBps) });
  const page = (key: 'terms' | 'privacy' | 'returns') =>
    ({ pathname: '/pages/[slug]', params: { slug: STATIC_PAGE_SLUGS[key][locale] } }) as never;

  return (
    <>
      <AlternateLocales
        hrefs={Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/checkout' }])) as never}
      />
      <div className="container-shop pt-4 pb-12 md:pt-6">
        <h1 className="mb-6">{t('title')}</h1>
        <CheckoutForm
          shippingOptions={shippingOptions}
          paymentOptions={paymentOptions}
          lines={cart!.lines
            .filter((x) => x.effectiveQuantity > 0)
            .map((x) => ({
              productId: x.productId,
              name: x.name,
              variant: x.variant,
              imageUrl: x.imageUrl,
              quantity: x.effectiveQuantity,
              lineTotalBani: x.lineTotalBani,
            }))}
          subtotalBani={cart!.totals.subtotalBani}
          volumeDiscountBani={cart!.totals.volumeDiscountBani}
          coupon={
            cart!.coupon
              ? {
                  code: cart!.coupon.code,
                  discountBani: cart!.coupon.discountBani,
                  freeShipping: cart!.coupon.freeShipping,
                }
              : null
          }
          pointsDiscountBani={cart!.totals.pointsDiscountBani}
          vatNote={vatNote}
          termsHref={page('terms')}
          privacyHref={page('privacy')}
          returnsHref={page('returns')}
          initial={initial}
        />
      </div>
    </>
  );
}
