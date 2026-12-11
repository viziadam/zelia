'use client';

import type { ComponentProps } from 'react';
import { useEffect, useSyncExternalStore } from 'react';
import { useParams } from 'next/navigation';
import { Link, usePathname } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';

type Href = ComponentProps<typeof Link>['href'];
export type AlternateHrefs = Record<AppLocale, Href>;

/**
 * Pages whose slugs differ per language (categories, products) publish the equivalent link for each
 * locale here, so the language switcher goes to the same page and not to a 404 or the home page.
 */
let current: AlternateHrefs | null = null;
const listeners = new Set<() => void>();
const set = (v: AlternateHrefs | null) => {
  current = v;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function AlternateLocales({ hrefs }: { hrefs: AlternateHrefs }) {
  const key = JSON.stringify(hrefs);
  useEffect(() => {
    set(JSON.parse(key) as AlternateHrefs);
    return () => set(null);
  }, [key]);
  return null;
}

/** Link target for "the same page in locale `l`" (falls back to the current route + params). */
export function useSwitchHref(): (l: AppLocale) => Href {
  const pathname = usePathname();
  const params = useParams();
  const alternates = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return (l) => alternates?.[l] ?? ({ pathname, params } as unknown as Href);
}
