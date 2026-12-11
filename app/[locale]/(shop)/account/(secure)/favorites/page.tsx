import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AlternateLocales } from '@/components/layout/alternate-locales';
import { ProductCard } from '@/components/shop/product-card';
import { buttonClasses } from '@/components/ui/button';
import type { Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';
import { isLocale, LOCALES } from '@/i18n/routing';
import { wishlistProductIds } from '@/server/account/customer';
import { requireCustomer } from '@/server/account/guard';
import { getCardLabels } from '@/server/catalog/actions';
import { loadCards } from '@/server/catalog/listing';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = await getTranslations({ locale, namespace: 'account.favorites' });
  return { title: t('metaTitle'), robots: { index: false, follow: false } };
}

export default async function FavoritesPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) return null;
  setRequestLocale(locale);
  const customer = await requireCustomer(locale);
  const t = await getTranslations('account.favorites');
  const ids = await wishlistProductIds(customer.id);
  const cards = await loadCards(ids, locale, await getCardLabels(locale));
  const ordered = ids.flatMap((id) => cards.filter((c) => c.id === id));
  return (
    <>
      <AlternateLocales
        hrefs={
          Object.fromEntries(LOCALES.map((x) => [x, { pathname: '/account/favorites' }])) as never
        }
      />
      <h1 className="mb-1">{t('title')}</h1>
      {ordered.length === 0 ? (
        <div className="mt-6 flex flex-col items-start gap-4">
          <p className="text-text-muted">{t('empty')}</p>
          <Link href="/" className={buttonClasses({ variant: 'secondary' })}>
            {t('browse')}
          </Link>
        </div>
      ) : (
        <>
          <p className="mb-6 text-body-sm text-text-muted">
            {t('count', { count: ordered.length })}
          </p>
          <ul
            data-testid="favorites-grid"
            className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-6"
          >
            {ordered.map((card) => (
              <li key={card.id}>
                <ProductCard product={card} locale={locale as Locale} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
