import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ForgotPasswordForm } from '@/components/account/auth-forms';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { Link } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.forgot' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function ForgotPasswordPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const t = await getTranslations('account.forgot');
  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(
            LOCALES.map((x) => [x, { pathname: '/account/forgot-password' }]),
          ) as never
        }
      />
      <div className="container-shop flex justify-center py-10 md:py-16">
        <div className="flex w-full max-w-md flex-col gap-6">
          <h1>{t('title')}</h1>
          <p className="text-text-muted">{t('text')}</p>
          <ForgotPasswordForm />
          <Link href="/account/login" className="text-body-sm underline">
            {t('back')}
          </Link>
        </div>
      </div>
    </>
  );
}
