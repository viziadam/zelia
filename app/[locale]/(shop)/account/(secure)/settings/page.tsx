import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PrivacyPanel, ProfileForm } from '@/components/account/settings-forms';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { isLocale, LOCALES } from '@/i18n/routing';
import { requireCustomer } from '@/server/account/guard';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.settings' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function SettingsPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const c = await requireCustomer(locale);
  const t = await getTranslations('account.settings');
  const requestedAt = c.deletionRequestedAt
    ? new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'Europe/Bucharest' }).format(
        c.deletionRequestedAt,
      )
    : null;
  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/settings' }])) as never
        }
      />
      <h1 className="mb-6">{t('title')}</h1>
      <h2 className="mb-4 text-h3">{t('profile')}</h2>
      <ProfileForm
        email={c.email}
        initial={{
          firstName: c.firstName ?? '',
          lastName: c.lastName ?? '',
          phone: c.phone ?? '',
          locale: c.locale,
          newsletter: c.newsletterOptIn,
        }}
      />
      <h2 className="mt-12 mb-4 text-h3">{t('privacy')}</h2>
      <PrivacyPanel requestedAt={requestedAt} />
    </>
  );
}
