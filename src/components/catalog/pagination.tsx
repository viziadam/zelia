import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { categoryHref } from '@/components/layout/category-link';
import { pagerItems } from '@/domain/catalog-listing';
import { serializeCatalogQuery, type CatalogQuery } from '@/domain/catalog-query';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import type { CategoryView } from '@/server/catalog/categories';

const item =
  'inline-flex size-10 items-center justify-center rounded-md text-body-sm tabular-nums hover:bg-surface-sand';

/** Real `?pagina=` links so every page is crawlable (SPEC 4.3). */
export async function Pagination({
  category,
  query,
  page,
  pageCount,
}: {
  category: CategoryView;
  query: CatalogQuery;
  page: number;
  pageCount: number;
}) {
  if (pageCount <= 1) return null;
  const t = await getTranslations('catalog.pagination');
  const hrefFor = (n: number) => {
    const qs = serializeCatalogQuery({ ...query, page: n });
    const base = categoryHref(category) as unknown as { pathname: string; params: unknown };
    return { ...base, query: Object.fromEntries(new URLSearchParams(qs)) } as never;
  };
  return (
    <nav aria-label={t('label')} className="mt-6 flex justify-center">
      <ul className="flex items-center gap-1">
        {page > 1 ? (
          <li>
            <Link href={hrefFor(page - 1)} aria-label={t('previous')} rel="prev" className={item}>
              <ChevronLeft aria-hidden strokeWidth={1.5} className="size-4" />
            </Link>
          </li>
        ) : null}
        {pagerItems(page, pageCount).map((n, i) =>
          n === null ? (
            <li key={`gap-${i}`} aria-hidden className="px-1 text-text-muted">
              …
            </li>
          ) : (
            <li key={n}>
              <Link
                href={hrefFor(n)}
                aria-label={n === page ? t('currentPage', { page: n }) : t('page', { page: n })}
                aria-current={n === page ? 'page' : undefined}
                className={cn(item, n === page && 'bg-primary text-surface hover:bg-primary')}
              >
                {n}
              </Link>
            </li>
          ),
        )}
        {page < pageCount ? (
          <li>
            <Link href={hrefFor(page + 1)} aria-label={t('next')} rel="next" className={item}>
              <ChevronRight aria-hidden strokeWidth={1.5} className="size-4" />
            </Link>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}
