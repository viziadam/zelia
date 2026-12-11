'use client';

import { useSyncExternalStore } from 'react';

/**
 * The visitor's saved product ids, loaded once per page load (by whichever heart appears first) and
 * shared by every heart on the page. Listing and product pages are cached and shared between visitors,
 * so the personal state cannot be part of the page itself.
 */
type Loader = () => Promise<string[]>;

let ids: ReadonlySet<string> = new Set();
let loaded = false;
let loading = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function ensureFavoritesLoaded(load: Loader): void {
  if (loaded || loading) return;
  loading = true;
  load()
    .then((list) => {
      ids = new Set(list);
      loaded = true;
    })
    .catch(() => undefined)
    .finally(() => {
      loading = false;
      emit();
    });
}

export function setFavoriteLocally(productId: string, on: boolean): void {
  const next = new Set(ids);
  if (on) next.add(productId);
  else next.delete(productId);
  ids = next;
  emit();
}

/** Forget everything (sign-in or sign-out changes whose favourites these are). */
export function resetFavorites(): void {
  ids = new Set();
  loaded = false;
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useIsFavorite = (productId: string): boolean =>
  useSyncExternalStore(
    subscribe,
    () => ids.has(productId),
    () => false,
  );
