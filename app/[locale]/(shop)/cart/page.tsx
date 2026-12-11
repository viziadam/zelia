import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CartLines } from '@/components/cart/cart-lines';
import { CouponBox } from '@/components/cart/coupon-box';
import { PointsBox } from '@/components/cart/points-box';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { FreeShippingBar } from '@/components/shop/commerce-bits';
import { buttonClasses } from '@/components/ui/button';
import { formatMoney, type Locale } from '@/domain/money';
import { formatRatePercent } from '@/domain/vat';
import { Link } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { CART_COOKIE, getCartView, isCartToken } from '@/server/cart/cart';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'cart' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function CartPage({ params }: Props) {
  const { locale: l } = await params;
  if (!isLocale(l)) return null;
  const locale = l;
  setRequestLocale(locale);
  const t = await getTranslations('cart');
  const tc = await getTranslations('cart.coupon');
  const tp = await getTranslations('cart.points');
  const tv2 = await getTranslations('cart.volume');
  const tv = await getTranslations('product.vat');
  const token = (await cookies()).get(CART_COOKIE)?.value;
  const cart = await getCartView(isCartToken(token) ? token : null, locale);
  const money = (n: number) => formatMoney(n, locale as Locale);

  const alternates = (
    <AlternateLocales
      hrefs={Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/cart' }])) as never}
    />
  );

  if (!cart || cart.lines.length === 0) {
    return (
      <>
        {alternates}
        <div className="container-shop flex flex-col items-center gap-6 py-16 text-center">
          <h1>{t('empty.title')}</h1>
          <p className="max-w-md text-text-muted">{t('empty.text')}</p>
          <Link href="/" className={buttonClasses({ size: 'lg' })}>
            {t('empty.cta')}
          </Link>
        </div>
      </>
    );
  }

  const { totals, vat } = cart;
  const fs = totals.freeShipping;
  const vatNote = cart.vatNoteOverride ?? tv(vat.noteKey, { rate: formatRatePercent(vat.rateBps) });
  const blocked = totals.hasIssues || totals.itemCount === 0;
  const checkout = (
    <Link
      href="/checkout"
      aria-disabled={blocked}
      className={cn(
        buttonClasses({ size: 'lg' }),
        'w-full',
        blocked && 'pointer-events-none opacity-50',
      )}
    >
      {t('checkout')}
    </Link>
  );

  return (
    <>
      {alternates}
      <div className="container-shop pt-4 pb-28 md:pt-6 lg:pb-12">
        <h1 className="mb-6">{t('titleCount', { count: totals.itemCount })}</h1>
        <div className="grid gap-8 lg:grid-cols-[1fr_24rem] lg:items-start">
          <CartLines lines={cart.lines} />

          <aside
            aria-label={t('summary.title')}
            className="flex flex-col gap-4 rounded-lg border border-border-subtle bg-surface p-5 lg:sticky lg:top-24"
          >
            <h2 className="text-h4">{t('summary.title')}</h2>
            {fs ? (
              <FreeShippingBar
                progress={fs.percent / 100}
                message={
                  fs.reached
                    ? t('freeShipping.reached')
                    : t('freeShipping.remaining', { amount: money(fs.remainingBani) })
                }
              />
            ) : null}
            {cart.volume.next ? (
              <p
                className="rounded-md bg-surface-sand p-3 text-body-sm"
                data-testid="cart-volume-next"
              >
                {tv2('next', {
                  amount: money(cart.volume.next.remainingBani),
                  percent: cart.volume.next.percentBps / 100,
                })}
              </p>
            ) : null}
            <CouponBox
              coupon={
                cart.coupon
                  ? {
                      code: cart.coupon.code,
                      description: cart.coupon.description,
                      freeShipping: cart.coupon.freeShipping,
                    }
                  : null
              }
              problem={cart.couponProblem}
            />
            {cart.loyalty ? <PointsBox data={cart.loyalty} /> : null}
            <dl className="flex flex-col gap-2 text-body-sm">
              <div className="flex justify-between gap-4">
                <dt>{t('summary.subtotal')}</dt>
                <dd className="tabular-nums">{money(totals.subtotalBani)}</dd>
              </div>
              {totals.volumeDiscountBani > 0 ? (
                <div
                  className="flex justify-between gap-4 text-accent-clay"
                  data-testid="cart-volume-line"
                >
                  <dt>{tv2('summary', { percent: (cart.volume.percentBps ?? 0) / 100 })}</dt>
                  <dd className="tabular-nums">−{money(totals.volumeDiscountBani)}</dd>
                </div>
              ) : null}
              {cart.coupon ? (
                <div
                  className="flex justify-between gap-4 text-accent-clay"
                  data-testid="cart-coupon-line"
                >
                  <dt>{tc('summary', { code: cart.coupon.code })}</dt>
                  <dd className="tabular-nums">
                    {cart.coupon.freeShipping
                      ? tc('freeShipping')
                      : `−${money(totals.couponDiscountBani)}`}
                  </dd>
                </div>
              ) : null}
              {totals.pointsDiscountBani > 0 ? (
                <div
                  className="flex justify-between gap-4 text-accent-clay"
                  data-testid="cart-points-line"
                >
                  <dt>{tp('summary')}</dt>
                  <dd className="tabular-nums">−{money(totals.pointsDiscountBani)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4">
                <dt>
                  {t('summary.shipping')}
                  {cart.shipping ? (
                    <span className="block text-caption text-text-muted">{cart.shipping.name}</span>
                  ) : null}
                </dt>
                <dd className="tabular-nums">
                  {totals.shippingBani === 0 ? t('summary.free') : money(totals.shippingBani)}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-t border-border-subtle pt-3 text-body font-semibold">
                <dt>{t('summary.total')}</dt>
                <dd className="tabular-nums" data-testid="cart-total">
                  {money(totals.totalBani)}
                </dd>
              </div>
            </dl>
            {totals.savingsBani > 0 ? (
              <p className="text-body-sm text-accent-clay">
                {t('summary.savings', { amount: money(totals.savingsBani) })}
              </p>
            ) : null}
            <p className="text-caption text-text-muted">{vatNote}</p>
            {blocked ? (
              <p role="status" className="text-body-sm text-error">
                {t('blocked')}
              </p>
            ) : null}
            <div className="hidden lg:block">{checkout}</div>
            <Link href="/" className="text-center text-body-sm text-text-muted underline">
              {t('continue')}
            </Link>
          </aside>
        </div>
      </div>

      <div
        role="region"
        aria-label={t('stickyLabel')}
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-4 border-t border-border-subtle bg-surface px-4 py-3 lg:hidden"
      >
        <span className="text-body font-semibold tabular-nums">{money(totals.totalBani)}</span>
        <div className="max-w-64 flex-1">{checkout}</div>
      </div>
    </>
  );
}
