'use client';

import { useSyncExternalStore } from 'react';

const QUERY = '(min-width: 1024px)'; // Tailwind `lg`

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
};

/** True on a desktop-sized viewport (false on the server and during hydration). */
export function useDesktop(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
