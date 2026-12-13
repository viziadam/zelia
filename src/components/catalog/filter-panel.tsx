'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Swatch } from '@/components/shop/swatch';
import { Checkbox } from '@/components/ui/checkbox';
import { Select } from '@/components/ui/select';
import { toggleValue, type CatalogQuery } from '@/domain/catalog-query';
import { cn } from '@/lib/cn';
import { slugify } from '@/lib/slug';
import type { Facets } from '@/server/catalog/listing';
import { PriceRange } from './price-range';

function Section({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group border-b border-border-subtle py-4">
      <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between text-body-sm font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          aria-hidden
          strokeWidth={1.5}
          className="size-4 transition-transform duration-fast group-open:rotate-180"
        />
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

type Props = {
  facets: Facets;
  query: CatalogQuery;
  onChange: (patch: Partial<CatalogQuery>) => void;
};

/** All filters of SPEC 4.3. Changes are applied immediately through `onChange`. */
export function FilterPanel({ facets, query, onChange }: Props) {
  const t = useTranslations('catalog.filters');
  return (
    <div>
      {facets.price && facets.price.maxLei > facets.price.minLei ? (
        <Section title={t('price')}>
          <PriceRange
            key={`${query.priceMinLei}-${query.priceMaxLei}`}
            min={facets.price.minLei}
            max={facets.price.maxLei}
            valueMin={query.priceMinLei}
            valueMax={query.priceMaxLei}
            onCommit={(a, b) => onChange({ priceMinLei: a, priceMaxLei: b })}
          />
        </Section>
      ) : null}

      {facets.attributes.map((attr) => {
        const selected = query.filters[attr.param] ?? [];
        const set = (next: string[]) =>
          onChange({ filters: { ...query.filters, [attr.param]: next } });
        return (
          <Section key={attr.key} title={attr.name}>
            {attr.type === 'COLOR' ? (
              <ul className="flex flex-wrap gap-2">
                {attr.options.map((o) => {
                  const on = selected.includes(o.key);
                  return (
                    <li key={o.key}>
                      <button
                        type="button"
                        aria-pressed={on}
                        aria-label={o.name}
                        title={o.name}
                        onClick={() => set(toggleValue(selected, o.key))}
                        className="inline-flex size-11 items-center justify-center rounded-pill md:size-9"
                      >
                        <Swatch
                          color={o.colorHex ?? 'transparent'}
                          name={o.name}
                          size="md"
                          active={on}
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ul className="flex flex-col gap-1">
                {attr.options.map((o) => (
                  <li key={o.key}>
                    <Checkbox
                      label={o.name}
                      checked={selected.includes(o.key)}
                      onChange={() => set(toggleValue(selected, o.key))}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>
        );
      })}

      {facets.brands.length > 1 ? (
        <Section title={t('brand')}>
          <ul className="flex flex-col gap-1">
            {facets.brands.map((b) => {
              const key = slugify(b);
              return (
                <li key={b}>
                  <Checkbox
                    label={b}
                    checked={query.brands.includes(key)}
                    onChange={() => onChange({ brands: toggleValue(query.brands, key) })}
                  />
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      <Section title={t('availability')} defaultOpen={query.inStock}>
        <Checkbox
          label={t('inStockOnly')}
          checked={query.inStock}
          onChange={(e) => onChange({ inStock: e.target.checked })}
        />
      </Section>

      {facets.cabinAirlines.length ? (
        <Section title={t('cabin')} defaultOpen={query.cabin !== null}>
          <p className={cn('mb-3 text-caption text-text-muted')}>{t('cabinHint')}</p>
          <Select
            label={t('cabin')}
            value={query.cabin ?? ''}
            onChange={(e) => onChange({ cabin: e.target.value || null })}
          >
            <option value="">{t('cabinAny')}</option>
            {facets.cabinAirlines.map((a) => (
              <option key={a.key} value={a.key}>
                {a.name}
              </option>
            ))}
          </Select>
        </Section>
      ) : null}
    </div>
  );
}
