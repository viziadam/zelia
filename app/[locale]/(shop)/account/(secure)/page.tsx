import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { OrderSummaryCard } from '@/components/account/order-summary-card';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { buttonClasses } from '@/components/ui/button';
import type { Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { listCustomerOrders } from '@/server/account/customer';
import { requireCustomer } from '@/server/account/guard';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.overview' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function AccountOverviewPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale);
  const t = await getTranslations('account.overview');
  const orders = (await listCustomerOrders(customer.id)).slice(0, 3);
  return (
    <>
      <AlternateLocales
        hrefs={Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account' }])) as never}
      />
      <h1 className="mb-1">{t('title')}</h1>
      <p className="mb-8 text-text-muted" data-testid="account-hello">
        {customer.firstName ? t('hello', { name: customer.firstName }) : t('helloAnonymous')}
      </p>
      <h2 className="mb-4 text-h3">{t('lastOrders')}</h2>
      {orders.length === 0 ? (
        <div className="flex flex-col items-start gap-4">
          <p className="text-text-muted">{t('noOrders')}</p>
          <Link href="/" className={buttonClasses({ variant: 'secondary' })}>
            {t('startShopping')}
          </Link>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {orders.map((o) => (
              <OrderSummaryCard key={o.publicId} order={o} locale={locale as Locale} />
            ))}
          </ul>
          <Link
            href="/account/orders"
            className="mt-4 inline-block text-body-sm font-medium underline"
          >
            {t('viewAll')}
          </Link>
        </>
      )}
    </>
  );
}
