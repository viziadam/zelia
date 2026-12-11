'use client';

import { useTranslations } from 'next-intl';
import { Select } from '@/components/ui/select';
import { PARAM, SORT_URL_VALUE, type Sort } from '@/domain/catalog-query';
import { useRouter } from '@/i18n/navigation';

export const SEARCH_SORTS = ['recommended', 'newest', 'price-asc', 'price-desc', 'name'] as const;

/** Sort order of the results page; changing it reloads the same query (page 1). */
export function SearchSortSelect({
  q,
  category,
  sort,
}: {
  q: string;
  category: string | null;
  sort: Sort;
}) {
  const t = useTranslations('search');
  const router = useRouter();
  return (
    <Select
      label={t('sortLabel')}
      value={sort}
      onChange={(e) => {
        const next = e.target.value as Sort;
        const query: Record<string, string> = { q };
        if (category) query.categorie = category;
        if (next !== 'recommended') query[PARAM.sort] = SORT_URL_VALUE[next];
        router.push({ pathname: '/search', query });
      }}
      className="w-full sm:w-56"
    >
      {SEARCH_SORTS.map((s) => (
        <option key={s} value={s}>
          {t(`sort.${s}`)}
        </option>
      ))}
    </Select>
  );
}
