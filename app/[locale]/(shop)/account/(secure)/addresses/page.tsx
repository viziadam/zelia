import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AddressManager } from '@/components/account/address-manager';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { isLocale, LOCALES } from '@/i18n/routing';
import { listAddresses } from '@/server/account/customer';
import { requireCustomer } from '@/server/account/guard';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.addresses' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function AddressesPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale);
  const t = await getTranslations('account.addresses');
  const rows = await listAddresses(customer.id);
  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/addresses' }])) as never
        }
      />
      <h1 className="mb-6">{t('title')}</h1>
      <AddressManager
        addresses={rows.map((a) => ({
          id: a.id,
          firstName: a.firstName,
          lastName: a.lastName,
          phone: a.phone,
          county: a.county,
          city: a.city,
          street: a.street,
          details: a.details ?? '',
          postalCode: a.postalCode,
          isDefault: a.isDefault,
        }))}
      />
    </>
  );
}
