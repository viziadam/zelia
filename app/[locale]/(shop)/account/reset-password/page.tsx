import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ResetPasswordForm } from '@/components/account/auth-forms';
import { Link } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { isResetTokenValid } from '@/server/account/customer';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.reset' });
  // The URL carries a secret token: never indexed, never sent on as a referrer.
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function ResetPasswordPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const t = await getTranslations('account.reset');
  const raw = (await searchParams).token;
  const token = typeof raw === 'string' ? raw : '';
  const valid = token !== '' && (await isResetTokenValid(token));
  return (
    <div className="container-shop flex justify-center py-10 md:py-16">
      <div className="flex w-full max-w-md flex-col gap-6">
        <h1>{t('title')}</h1>
        {valid ? (
          <ResetPasswordForm token={token} />
        ) : (
          <div className="flex flex-col gap-4">
            <p
              role="alert"
              className="rounded-md border border-border-subtle bg-surface-sand p-4 text-body-sm"
            >
              {t('invalid')}
            </p>
            <Link href="/account/forgot-password" className="text-body-sm underline">
              {t('requestNew')}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
