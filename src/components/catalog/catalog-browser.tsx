'use client';

import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { controlBorder, controlClasses } from '@/components/ui/field';
import { Sheet } from '@/components/ui/sheet';
import {
  activeFilters,
  clearFilters,
  SORTS,
  withoutFilter,
  type ActiveFilter,
  type CatalogQuery,
  type Sort,
} from '@/domain/catalog-query';
import { cn } from '@/lib/cn';
import { slugify } from '@/lib/slug';
import type { Facets } from '@/server/catalog/listing';
import { FilterPanel } from './filter-panel';
import { useCatalogNavigation } from './use-catalog-navigation';

type Props = {
  facets: Facets;
  query: CatalogQuery;
  total: number;
  /** The server-rendered result list (grid + pagination). */
  children: ReactNode;
};

/**
 * Sidebar (desktop) / bottom sheet (mobile) with the filters, the toolbar with active-filter chips and
 * the sort order, around the result list. Every change navigates to the new URL.
 */
export function CatalogBrowser({ facets, query, total, children }: Props) {
  const t = useTranslations('catalog');
  const { apply, hrefFor, pending } = useCatalogNavigation(query);
  const [sheetOpen, setSheetOpen] = useState(false);
  const active = activeFilters(query);

  const label = (f: ActiveFilter): string => {
    switch (f.kind) {
      case 'attribute': {
        const opt = facets.attributes
          .find((a) => a.param === f.param)
          ?.options.find((o) => o.key === f.value);
        return opt?.name ?? f.value;
      }
      case 'brand':
        return facets.brands.find((b) => slugify(b) === f.value) ?? f.value;
      case 'price': {
        const [a, b] = f.value.split('-');
        const unit = t('filters.priceUnit');
        return a && b ? `${a}–${b} ${unit}` : a ? `≥ ${a} ${unit}` : `≤ ${b} ${unit}`;
      }
      case 'inStock':
        return t('filters.inStock');
      case 'cabin':
        return t('filters.cabinFits', {
          airline: facets.cabinAirlines.find((a) => a.key === f.value)?.name ?? f.value,
        });
    }
  };

  const panel = <FilterPanel facets={facets} query={query} onChange={apply} />;
  const count = t('productCount', { count: total });

  return (
    <div className="container-shop grid gap-x-8 gap-y-4 pb-16 lg:grid-cols-[280px_1fr]">
      <aside aria-label={t('filters.title')} className="hidden lg:block">
        <h2 className="sr-only">{t('filters.title')}</h2>
        {panel}
      </aside>

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 pb-4">
          <Sheet
            open={sheetOpen}
            onOpenChange={setSheetOpen}
            title={t('filters.title')}
            closeLabel={t('filters.close')}
            side="bottom"
            trigger={
              <Button variant="secondary" size="sm" className="lg:hidden">
                <SlidersHorizontal aria-hidden strokeWidth={1.5} className="size-4" />
                {t('filters.open')}
                {active.length ? ` (${active.length})` : ''}
              </Button>
            }
            footer={
              <Button size="lg" className="w-full" onClick={() => setSheetOpen(false)}>
                {t('filters.show', { count: total })}
              </Button>
            }
          >
            {panel}
          </Sheet>

          <p className="text-body-sm font-semibold" role="status" aria-live="polite">
            {count}
          </p>

          <div className="order-last flex w-full flex-wrap items-center gap-2 lg:order-none lg:w-auto lg:flex-1">
            {active.map((f) => (
              <Chip
                key={`${f.kind}:${f.param}:${f.value}`}
                removeLabel={t('filters.removeFilter', { name: label(f) })}
                onClick={() => apply(withoutFilter(query, f))}
              >
                {label(f)}
              </Chip>
            ))}
            {active.length ? (
              <a
                href={hrefFor(clearFilters(query))}
                onClick={(e) => {
                  e.preventDefault();
                  apply(clearFilters(query));
                }}
                className="text-body-sm underline underline-offset-4"
              >
                {t('filters.clear')}
              </a>
            ) : null}
          </div>

          <div className="ml-auto flex items-center">
            <label className="sr-only" htmlFor="catalog-sort">
              {t('sort.label')}
            </label>
            <div className="relative">
              <ChevronDown
                aria-hidden
                strokeWidth={1.5}
                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
              />
              <select
                id="catalog-sort"
                value={query.sort}
                onChange={(e) => apply({ sort: e.target.value as Sort })}
                className={cn(
                  controlClasses,
                  controlBorder(),
                  'h-10 min-w-48 appearance-none py-0 pr-9 text-body-sm',
                )}
              >
                {SORTS.map((s) => (
                  <option key={s} value={s}>
                    {t(`sort.${s}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div
          aria-busy={pending}
          className={cn('transition-opacity duration-base', pending && 'opacity-50')}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
