import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LoginForm } from '@/components/account/auth-forms';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { Link, redirect } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { getCurrentCustomer } from '@/server/customer-auth';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.login' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function LoginPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  if (await getCurrentCustomer()) redirect({ href: '/account', locale });
  const t = await getTranslations('account.login');
  return (
    <>
      <AlternateLocales
        hrefs={Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/login' }])) as never}
      />
      <div className="container-shop flex justify-center py-10 md:py-16">
        <div className="flex w-full max-w-md flex-col gap-6">
          <h1>{t('title')}</h1>
          <LoginForm />
          <div className="flex flex-col gap-1 border-t border-border-subtle pt-6 text-body-sm">
            <p>
              {t('noAccount')}{' '}
              <Link href="/account/register" className="font-medium underline">
                {t('register')}
              </Link>
            </p>
            <p className="text-text-muted">{t('guestNote')}</p>
          </div>
        </div>
      </div>
    </>
  );
}
