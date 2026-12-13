import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { WithdrawOrder } from '@/components/account/withdraw-order';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { Badge } from '@/components/ui/badge';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { formatMoney, type Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { formatShortDate } from '@/lib/format-date';
import { getCustomerOrder } from '@/server/account/customer';
import { requireCustomer } from '@/server/account/guard';
import { reviewLinksForOrder } from '@/server/reviews';

type Props = { params: Promise<{ locale: string; publicId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.orders' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function OrderDetailPage({ params }: Props) {
  const { locale, publicId } = await params;
  if (!isLocale(locale) || !/^[A-Za-z0-9_-]{10,40}$/.test(publicId)) notFound();
  setRequestLocale(locale);
  const customer = await requireCustomer(locale);
  // Scoped to the signed-in customer: somebody else's order id is simply "not found".
  const order = await getCustomerOrder(customer.id, publicId);
  if (!order) notFound();
  const reviewLinks = await reviewLinksForOrder(order.id);
  const tr = await getTranslations('reviews');
  const t = await getTranslations('account.order');
  const to = await getTranslations('account.orders');
  const tc = await getTranslations('confirmation');
  const money = (n: number) => formatMoney(n, locale as Locale);
  const tracking =
    order.trackingUrl && /^https?:\/\//i.test(order.trackingUrl) ? order.trackingUrl : null;
  const payment =
    order.paymentMethod === 'CARD'
      ? order.paymentStatus === 'PAID'
        ? tc('paymentCard')
        : tc('paymentPending')
      : tc('paymentCod', { amount: money(order.totalBani) });
  return (
    <>
      <Link href="/account/orders" className="mb-4 inline-block text-body-sm underline">
        {t('back')}
      </Link>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 data-testid="order-detail-title">{t('title', { number: order.number })}</h1>
        <Badge>{to(`status.${order.status}`)}</Badge>
      </div>
      <dl className="mb-8 grid grid-cols-1 gap-4 text-body-sm sm:grid-cols-2">
        <div>
          <dt className="text-text-muted">{t('payment')}</dt>
          <dd>{payment}</dd>
        </div>
        {order.expectedDeliveryDate ? (
          <div>
            <dt className="text-text-muted">{t('status')}</dt>
            <dd>
              {t('delivery', {
                date: formatShortDate(
                  order.expectedDeliveryDate.toISOString().slice(0, 10),
                  locale,
                ),
              })}
            </dd>
          </div>
        ) : null}
        {order.carrier ? (
          <div>
            <dt className="text-text-muted">{t('carrier')}</dt>
            <dd>{order.carrier}</dd>
          </div>
        ) : null}
        {order.trackingNumber ? (
          <div>
            <dt className="text-text-muted">{t('tracking')}</dt>
            <dd>
              {tracking ? (
                <a href={tracking} target="_blank" rel="noopener noreferrer" className="underline">
                  {order.trackingNumber}
                </a>
              ) : (
                order.trackingNumber
              )}
            </dd>
          </div>
        ) : null}
      </dl>

      <h2 className="mb-3 text-h3">{tc('items')}</h2>
      <ul className="mb-6 flex flex-col divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 p-3">
            <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-surface-sand">
              {item.imageUrl ? (
                <Image src={item.imageUrl} alt="" fill sizes="64px" className="object-cover" />
              ) : (
                <PlaceholderImage />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-medium">{item.name}</p>
              {item.variantLabel ? (
                <p className="text-body-sm text-text-muted">{item.variantLabel}</p>
              ) : null}
              <p className="text-body-sm text-text-muted">
                {tc('quantity', { count: item.quantity })}
              </p>
              {(() => {
                const r = reviewLinks.get(item.id);
                if (!r) return null;
                return r === 'done' ? (
                  <p className="text-body-sm text-text-muted">{tr('orderDone')}</p>
                ) : (
                  <Link
                    href={{ pathname: '/review', query: { token: r.token } }}
                    className="text-body-sm underline"
                    data-testid="write-review-link"
                  >
                    {tr('orderLink')}
                  </Link>
                );
              })()}
            </div>
            <p className="font-medium whitespace-nowrap">{money(item.lineTotalBani)}</p>
          </li>
        ))}
      </ul>

      <h2 className="mb-3 text-h3">{tc('totals')}</h2>
      <dl className="mb-8 flex max-w-sm flex-col gap-1.5 text-body-sm">
        <div className="flex justify-between">
          <dt className="text-text-muted">{tc('subtotal')}</dt>
          <dd>{money(order.subtotalBani)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-text-muted">{tc('shipping')}</dt>
          <dd>{order.shippingBani === 0 ? tc('free') : money(order.shippingBani)}</dd>
        </div>
        {order.codFeeBani > 0 ? (
          <div className="flex justify-between">
            <dt className="text-text-muted">{tc('codFee')}</dt>
            <dd>{money(order.codFeeBani)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between border-t border-border-subtle pt-2 text-body font-semibold">
          <dt>{tc('total')}</dt>
          <dd>{money(order.totalBani)}</dd>
        </div>
        {order.vatNote ? (
          <p className="pt-1 text-caption text-text-muted">{order.vatNote}</p>
        ) : null}
      </dl>

      <h2 className="mb-3 text-h3">{tc('address')}</h2>
      <address className="mb-8 text-body-sm not-italic">
        {order.shipFirstName} {order.shipLastName}
        <br />
        {order.shipStreet}
        {order.shipDetails ? <>, {order.shipDetails}</> : null}
        <br />
        {order.shipPostalCode} {order.shipCity}, {order.shipCounty}
        <br />
        {order.phone}
      </address>

      {order.status === 'RETURN_IN_PROGRESS' ? (
        <p
          className="mb-4 rounded-lg border border-border-subtle bg-surface-sand p-5 text-body-sm font-medium"
          data-testid="withdraw-returning"
        >
          {t('withdrawReturning')}
        </p>
      ) : order.status !== 'CANCELLED' && order.status !== 'REFUNDED' ? (
        <div className="mb-6">
          <WithdrawOrder publicId={order.publicId} />
        </div>
      ) : null}

      <Link
        href={{ pathname: '/pages/[slug]', params: { slug: STATIC_PAGE_SLUGS.withdrawal[locale] } }}
        className="text-body-sm underline"
      >
        {t('withdrawal')}
      </Link>
    </>
  );
}
