import type { Metadata } from 'next';
import Image from 'next/image';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ReviewForm } from '@/components/reviews/review-form';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { Link } from '@/i18n/navigation';
import { isLocale } from '@/i18n/routing';
import { loadReviewTarget } from '@/server/reviews';

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'reviews.write' });
  // The URL carries a signed token: never indexed, never sent on as a referrer.
  return {
    title: t('metaTitle'),
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

export default async function WriteReviewPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const t = await getTranslations('reviews.write');
  const raw = (await searchParams).token;
  const token = typeof raw === 'string' ? raw : '';
  const target = await loadReviewTarget(token);
  return (
    <div className="container-shop flex justify-center py-10 md:py-16">
      <div className="flex w-full max-w-xl flex-col gap-6">
        <h1>{t('title')}</h1>
        {target.ok ? (
          <>
            <div className="flex items-center gap-3 rounded-lg border border-border-subtle bg-surface p-3">
              <div className="relative size-16 shrink-0 overflow-hidden rounded-md bg-surface-sand">
                {target.imageUrl ? (
                  <Image src={target.imageUrl} alt="" fill sizes="64px" className="object-cover" />
                ) : (
                  <PlaceholderImage />
                )}
              </div>
              <div>
                <p className="font-medium" data-testid="review-product">
                  {target.name}
                </p>
                {target.variantLabel ? (
                  <p className="text-body-sm text-text-muted">{target.variantLabel}</p>
                ) : null}
              </div>
            </div>
            <p className="text-body-sm text-text-muted">{t('intro')}</p>
            <ReviewForm token={token} defaultName={target.authorName} />
          </>
        ) : (
          <p
            role="alert"
            data-testid="review-blocked"
            className="rounded-md border border-border-subtle bg-surface-sand p-4 text-body-sm"
          >
            {t(`errors.${target.code}`)}
          </p>
        )}
        <Link href="/" className="text-body-sm underline">
          {t('back')}
        </Link>
      </div>
    </div>
  );
}
