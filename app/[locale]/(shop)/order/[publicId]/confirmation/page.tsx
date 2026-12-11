import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Check } from 'lucide-react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { buttonClasses } from '@/components/ui/button';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { formatMoney, type Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { formatShortDate } from '@/lib/format-date';
import { PaymentPanel } from '@/components/checkout/payment-panel';
import { prisma } from '@/server/db';
import { preparePayment, type PreparedPayment } from '@/server/payments/orders';

type Props = {
  params: Promise<{ locale: string; publicId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'confirmation' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function OrderConfirmationPage({ params, searchParams }: Props) {
  const { locale: l, publicId } = await params;
  if (!isLocale(l) || !/^[A-Za-z0-9_-]{10,40}$/.test(publicId)) notFound();
  const locale = l;
  setRequestLocale(locale);
  const load = () =>
    prisma.order.findUnique({
      where: { publicId },
      include: { items: { orderBy: { id: 'asc' } } },
    });
  let order = await load();
  if (!order) notFound();

  // Card orders: open (or re-use) the payment intent. If the provider already reports success – the
  // shopper came back from the bank before the webhook – this also marks the order paid.
  let payment: PreparedPayment = { state: 'unavailable' };
  if (order.paymentMethod === 'CARD' && order.paymentStatus !== 'PAID') {
    payment = await preparePayment(publicId).catch(() => ({ state: 'unavailable' }) as const);
    if (payment.state === 'paid') order = (await load())!;
  }
  const sp = await searchParams;
  const awaitingPayment = order.paymentMethod === 'CARD' && order.paymentStatus !== 'PAID';

  const t = await getTranslations('confirmation');
  const tp = await getTranslations('payment');
  const money = (n: number) => formatMoney(n, locale as Locale);
  const page = (key: 'withdrawal' | 'returns') =>
    ({ pathname: '/pages/[slug]', params: { slug: STATIC_PAGE_SLUGS[key][locale] } }) as never;
  const paymentNote =
    order.paymentMethod === 'COD'
      ? t('paymentCod', { amount: money(order.totalBani) })
      : order.paymentStatus === 'PAID'
        ? t('paymentCard')
        : t('paymentPending');

  return (
    <div className="container-shop max-w-4xl pt-6 pb-12">
      <div className="flex flex-col items-center gap-3 text-center">
        {awaitingPayment ? null : (
          <span className="inline-flex size-14 items-center justify-center rounded-pill bg-accent-pine-soft text-accent-pine">
            <Check aria-hidden strokeWidth={1.5} className="size-7" />
          </span>
        )}
        <h1>{awaitingPayment ? t('awaitingTitle') : t('title')}</h1>
        <p className="text-h4" data-testid="order-number">
          {t('orderNumber', { number: order.number })}
        </p>
        <p className="text-text-muted">{t('emailNote', { email: order.email })}</p>
        {order.expectedDeliveryDate ? (
          <p className="font-medium">
            {t('deliveryEta', {
              date: formatShortDate(order.expectedDeliveryDate.toISOString().slice(0, 10), locale),
            })}
          </p>
        ) : null}
        <p className="max-w-xl text-body-sm text-text-muted">{paymentNote}</p>
      </div>

      {awaitingPayment ? (
        payment.state === 'pay' ? (
          <PaymentPanel
            publicId={order.publicId}
            amountBani={order.totalBani}
            kind={payment.kind}
            clientSecret={payment.clientSecret}
            publishableKey={payment.publishableKey}
            failedReturn={sp.redirect_status === 'failed' || order.paymentStatus === 'FAILED'}
          />
        ) : (
          <p role="alert" className="mx-auto mt-8 max-w-xl text-center text-body-sm text-error">
            {tp('unavailable')}
          </p>
        )
      ) : null}

      <div className="mt-10 grid gap-6 md:grid-cols-[1fr_20rem] md:items-start">
        <section
          aria-labelledby="oc-items"
          className="rounded-lg border border-border-subtle bg-surface p-5"
        >
          <h2 id="oc-items" className="mb-4 text-h4">
            {t('items')}
          </h2>
          <ul className="flex flex-col gap-4">
            {order.items.map((i) => (
              <li key={i.id} className="flex gap-3">
                <span className="relative block aspect-[4/5] w-16 shrink-0 overflow-hidden rounded-sm bg-surface-sand">
                  {i.imageUrl ? (
                    <Image
                      src={i.imageUrl}
                      alt=""
                      fill
                      sizes="64px"
                      unoptimized={i.imageUrl.endsWith('.svg')}
                      className="object-contain"
                    />
                  ) : (
                    <PlaceholderImage kind="bag" />
                  )}
                </span>
                <span className="flex min-w-0 flex-1 flex-col text-body-sm">
                  <span>{i.name}</span>
                  <span className="text-caption text-text-muted">
                    {[i.variantLabel, t('quantity', { count: i.quantity })]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 text-body-sm tabular-nums">{money(i.lineTotalBani)}</span>
              </li>
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-6">
          <section
            aria-labelledby="oc-totals"
            className="rounded-lg border border-border-subtle bg-surface p-5"
          >
            <h2 id="oc-totals" className="mb-3 text-h4">
              {t('totals')}
            </h2>
            <dl className="flex flex-col gap-2 text-body-sm">
              <div className="flex justify-between gap-4">
                <dt>{t('subtotal')}</dt>
                <dd className="tabular-nums">{money(order.subtotalBani)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt>
                  {t('shipping')}
                  <span className="block text-caption text-text-muted">
                    {order.shippingMethodName}
                  </span>
                </dt>
                <dd className="tabular-nums">
                  {order.shippingBani === 0 ? t('free') : money(order.shippingBani)}
                </dd>
              </div>
              {order.codFeeBani > 0 ? (
                <div className="flex justify-between gap-4">
                  <dt>{t('codFee')}</dt>
                  <dd className="tabular-nums">{money(order.codFeeBani)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4 border-t border-border-subtle pt-3 text-body font-semibold">
                <dt>{t('total')}</dt>
                <dd className="tabular-nums" data-testid="order-total">
                  {money(order.totalBani)}
                </dd>
              </div>
            </dl>
            {order.vatNote ? (
              <p className="mt-3 text-caption text-text-muted">{order.vatNote}</p>
            ) : null}
          </section>

          <section
            aria-labelledby="oc-address"
            className="rounded-lg border border-border-subtle bg-surface p-5"
          >
            <h2 id="oc-address" className="mb-3 text-h4">
              {t('address')}
            </h2>
            <address className="text-body-sm not-italic">
              {order.shipFirstName} {order.shipLastName}
              <br />
              {order.shipStreet}
              {order.shipDetails ? `, ${order.shipDetails}` : ''}
              <br />
              {order.shipPostalCode} {order.shipCity}, {order.shipCounty}
              <br />
              {order.phone}
            </address>
          </section>
        </div>
      </div>

      <section
        aria-labelledby="oc-withdrawal"
        className="mt-6 rounded-lg bg-surface-sand p-5 text-body-sm"
      >
        <h2 id="oc-withdrawal" className="mb-2 text-h4">
          {t('withdrawalTitle')}
        </h2>
        <p>{t('withdrawalText')}</p>
        <p className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
          <Link href={page('withdrawal')} className="underline">
            {t('withdrawalForm')}
          </Link>
          <Link href={page('returns')} className="underline">
            {t('returnsInfo')}
          </Link>
        </p>
      </section>

      <div className="mt-8 flex justify-center">
        <Link href="/" className={buttonClasses({ size: 'lg' })}>
          {t('continue')}
        </Link>
      </div>
    </div>
  );
}
