'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { ProductCard, type ProductCardData } from '@/components/shop/product-card';
import type { Locale } from '@/domain/money';
import { loadCardsByIds } from '@/server/catalog/actions';

const KEY = 'recently-viewed';
const MAX = 8;

/**
 * "Recently viewed": ids live only in this browser (localStorage, a functional feature that needs no
 * consent); the cards are rendered by the server. The current product is recorded but not shown.
 */
export function RecentlyViewed({ currentId }: { currentId: string }) {
  const t = useTranslations('product');
  const locale = useLocale() as Locale;
  const [cards, setCards] = useState<ProductCardData[]>([]);

  useEffect(() => {
    let stored: string[] = [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      if (Array.isArray(parsed)) stored = parsed.filter((x): x is string => typeof x === 'string');
    } catch {
      /* ignore corrupt data */
    }
    const others = stored.filter((id) => id !== currentId);
    localStorage.setItem(KEY, JSON.stringify([currentId, ...others].slice(0, MAX)));
    if (!others.length) return;
    let cancelled = false;
    loadCardsByIds(locale, others.slice(0, 4)).then((c) => !cancelled && setCards(c));
    return () => {
      cancelled = true;
    };
  }, [currentId, locale]);

  if (!cards.length) return null;
  return (
    <section aria-labelledby="recent-heading" className="container-shop py-10">
      <h2 id="recent-heading" className="mb-6 text-h3">
        {t('recent')}
      </h2>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4">
        {cards.map((p) => (
          <li key={p.id}>
            <ProductCard product={p} locale={locale} wishlistLabel={t('wishlist')} />
          </li>
        ))}
      </ul>
    </section>
  );
}
