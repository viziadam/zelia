'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { ProductCard, type ProductCardData } from '@/components/shop/product-card';
import { Button } from '@/components/ui/button';
import type { Locale } from '@/domain/money';
import { loadMoreProducts } from '@/server/catalog/actions';

type Props = {
  cards: ProductCardData[];
  total: number;
  page: number;
  pageCount: number;
  categoryKey: string;
  /** Query string of the current URL without "?" (filters + sort). */
  search: string;
};

/** 2/3-column grid with "Încarcă mai multe" appending the next page in place (SPEC 4.3). */
export function ProductGrid({ cards, total, page, pageCount, categoryKey, search }: Props) {
  const t = useTranslations('catalog');
  const locale = useLocale() as Locale;
  const [extra, setExtra] = useState<ProductCardData[]>([]);
  const [lastPage, setLastPage] = useState(page);
  const [pending, start] = useTransition();
  const all = [...cards, ...extra];
  const hasMore = lastPage < pageCount;

  const loadMore = () =>
    start(async () => {
      const res = await loadMoreProducts({ locale, categoryKey, search, page: lastPage + 1 });
      if (!res) return;
      setExtra((prev) => [
        ...prev,
        ...res.cards.filter(
          (c) => !prev.some((p) => p.id === c.id) && !cards.some((p) => p.id === c.id),
        ),
      ]);
      setLastPage(res.page);
    });

  return (
    <div>
      {/* Keeps the heading order valid: the cards' titles are h3. */}
      <h2 className="sr-only">{t('productList')}</h2>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 md:gap-x-4 lg:grid-cols-3">
        {all.map((p, i) => (
          <li key={p.id}>
            <ProductCard
              product={p}
              locale={locale}
              priority={i < 4}
              sizes="(min-width:1280px) 25vw, (min-width:1024px) 28vw, 50vw"
            />
          </li>
        ))}
      </ul>
      <div className="mt-10 flex flex-col items-center gap-3">
        <p className="text-caption text-text-muted" role="status">
          {t('pagination.showing', { shown: all.length, total })}
        </p>
        {hasMore ? (
          <Button variant="secondary" size="lg" loading={pending} onClick={loadMore}>
            {pending ? t('pagination.loading') : t('pagination.loadMore')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
