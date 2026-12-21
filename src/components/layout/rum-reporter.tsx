'use client';

// TODO(owner-decision): anonymous and cookieless, so it runs without consent; the lawyer confirms the privacy-notice wording.

import { useEffect } from 'react';

type Reported = { name: string; value: number };

/**
 * Real-user performance measurement (S5.7). After the page has loaded and the browser is idle, it loads the
 * small `web-vitals` library and sends the final values once, when the visitor leaves or hides the tab. The
 * beacon carries only the path, a device class and the numbers: no cookie, no identifier.
 */
export function RumReporter() {
  useEffect(() => {
    if (typeof navigator.sendBeacon !== 'function') return;
    const values = new Map<string, number>();
    // Vitals describe the page that was loaded, so the path is taken now and not when the visitor leaves.
    const path = location.pathname;

    const flush = () => {
      if (values.size === 0) return;
      const metrics: Reported[] = [...values].map(([name, value]) => ({ name, value }));
      values.clear();
      navigator.sendBeacon(
        '/api/rum',
        JSON.stringify({
          path,
          device: window.innerWidth < 768 ? 'mobile' : 'desktop',
          metrics,
        }),
      );
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    const start = () => {
      void import('web-vitals').then(({ onCLS, onFCP, onINP, onLCP, onTTFB }) => {
        const keep = (m: { name: string; value: number }) => values.set(m.name, m.value);
        onTTFB(keep);
        onFCP(keep);
        onLCP(keep);
        onCLS(keep);
        onINP(keep);
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', flush);
      });
    };
    const idle = () => {
      if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 5000 });
      else setTimeout(start, 2000);
    };
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });

    return () => {
      window.removeEventListener('load', idle);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', flush);
    };
  }, []);
  return null;
}
