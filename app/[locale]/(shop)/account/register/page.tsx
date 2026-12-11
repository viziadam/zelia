import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RegisterForm } from '@/components/account/auth-forms';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { Link, redirect } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { getCurrentCustomer } from '@/server/customer-auth';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.register' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function RegisterPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  if (await getCurrentCustomer()) redirect({ href: '/account', locale });
  const t = await getTranslations('account.register');
  const page = (key: 'terms' | 'privacy') =>
    ({ pathname: '/pages/[slug]', params: { slug: STATIC_PAGE_SLUGS[key][locale] } }) as never;
  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/register' }])) as never
        }
      />
      <div className="container-shop flex justify-center py-10 md:py-16">
        <div className="flex w-full max-w-md flex-col gap-6">
          <h1>{t('title')}</h1>
          <RegisterForm termsHref={page('terms')} privacyHref={page('privacy')} />
          <p className="border-t border-border-subtle pt-6 text-body-sm">
            {t('haveAccount')}{' '}
            <Link href="/account/login" className="font-medium underline">
              {t('login')}
            </Link>
          </p>
        </div>
      </div>
    </>
  );
}
