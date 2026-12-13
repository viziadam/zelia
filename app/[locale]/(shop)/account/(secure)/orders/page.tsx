import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { OrderSummaryCard } from '@/components/account/order-summary-card';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import type { Locale } from '@/domain/money';
import { isLocale, LOCALES } from '@/i18n/routing';
import { listCustomerOrders } from '@/server/account/customer';
import { requireCustomer } from '@/server/account/guard';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.orders' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function OrdersPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale);
  const t = await getTranslations('account.orders');
  const orders = await listCustomerOrders(customer.id);
  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/orders' }])) as never
        }
      />
      <h1 className="mb-6">{t('title')}</h1>
      {orders.length === 0 ? (
        <p className="text-text-muted">{t('empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="order-list">
          {orders.map((o) => (
            <OrderSummaryCard key={o.publicId} order={o} locale={locale as Locale} />
          ))}
        </ul>
      )}
    </>
  );
}
