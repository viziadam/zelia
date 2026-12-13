'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { serializeCatalogQuery, updateQuery, type CatalogQuery } from '@/domain/catalog-query';

/**
 * Applies a query change by navigating to the new URL (the URL is the state). The current path already
 * contains the locale prefix and slugs, so it is reused as is.
 */
export function useCatalogNavigation(query: CatalogQuery) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const hrefFor = (q: CatalogQuery) => {
    const qs = serializeCatalogQuery(q);
    return qs ? `${pathname}?${qs}` : pathname;
  };

  const apply = (patch: Partial<CatalogQuery>) => {
    const next = updateQuery(query, patch);
    startTransition(() => router.push(hrefFor(next), { scroll: false }));
  };

  return { apply, hrefFor, pending };
}
