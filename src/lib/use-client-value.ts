'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Reads a browser-only value (cookie, localStorage, navigator) without setState-in-effect.
 * `read` must return a primitive; `serverValue` is used for SSR and the hydration pass.
 */
export function useClientValue<T extends string | number | boolean | null>(
  read: () => T,
  serverValue: T,
  events: string[] = [],
): T {
  const key = events.join('|');
  const subscribe = useCallback(
    (cb: () => void) => {
      const list = key ? key.split('|') : [];
      list.forEach((e) => window.addEventListener(e, cb));
      return () => list.forEach((e) => window.removeEventListener(e, cb));
    },
    [key],
  );
  return useSyncExternalStore(subscribe, read, () => serverValue);
}
