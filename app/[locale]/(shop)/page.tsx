import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Hero } from '@/components/home/hero';
import { CategoryTiles, ProductRow, TravelGuide, UspBar } from '@/components/home/sections';
import type { Locale } from '@/domain/money';
import { isLocale } from '@/i18n/routing';
import { getCardLabels } from '@/server/catalog/actions';
import { loadHome } from '@/server/home';
import { notFound } from 'next/navigation';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const now = new Date();
  const [blocks, t] = await Promise.all([
    loadHome(locale, await getCardLabels(locale), now),
    getTranslations('catalog.card'),
  ]);
  const heroSeen = blocks.some((b) => b.type === 'hero');
  return (
    <>
      {blocks.map((b) => {
        switch (b.type) {
          case 'hero':
            return <Hero key={b.id} slides={b.slides} secondary={b.secondary} />;
          case 'category_tiles':
            return <CategoryTiles key={b.id} block={b} />;
          case 'new_products':
          case 'promotions':
            return (
              <ProductRow
                key={b.id}
                block={b}
                locale={locale as Locale}
                nowIso={now.toISOString()}
                wishlistLabel={t('wishlist')}
              />
            );
          case 'travel_guide':
            return <TravelGuide key={b.id} block={b} />;
          case 'usp':
            return <UspBar key={b.id} block={b} />;
          default:
            return null;
        }
      })}
      {heroSeen ? null : (
        <h1 className="sr-only">
          {(await getTranslations('meta'))('title', {
            brand: process.env.BRAND_NAME || '{{BRAND}}',
          })}
        </h1>
      )}
    </>
  );
}
