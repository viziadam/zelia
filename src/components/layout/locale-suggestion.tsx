'use client';

import dynamic from 'next/dynamic';

// Renders nothing on the server and only matters after hydration, so its code loads after the first paint.
const Bar = dynamic(() => import('./locale-suggestion-bar').then((m) => m.LocaleSuggestionBar), {
  ssr: false,
});

/** Discreet bar offering HU/EN when the browser language differs from the page (no automatic redirect). */
export function LocaleSuggestion() {
  return <Bar />;
}
