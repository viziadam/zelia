import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { unsubscribeByToken } from '@/server/newsletter';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'newsletter.unsubscribe' });
  // The URL carries a secret token: never indexed, never sent on as a referrer.
  return { title: t('title'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function NewsletterLinkPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const t = await getTranslations('newsletter.unsubscribe');
  const raw = (await searchParams).token;
  // Opening the link is the action; repeating it is harmless (both steps are idempotent).
  const result = await unsubscribeByToken(typeof raw === 'string' ? raw : '');
  return (
    <div className="container-shop flex justify-center py-10 md:py-16">
      <div className="flex w-full max-w-md flex-col gap-6">
        <h1>{t('title')}</h1>
        <p
          role={result === 'ok' ? 'status' : 'alert'}
          data-testid="newsletter-result"
          className="rounded-md border border-border-subtle bg-surface-sand p-4 text-body-sm"
        >
          {t(result)}
        </p>
        <Link href="/" className="text-body-sm underline">
          {t('home')}
        </Link>
      </div>
    </div>
  );
}
