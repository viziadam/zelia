'use client';

import { useEffect } from 'react';
import { CONSENT_DEFAULT, consentModeState, trackingAllowed } from '@/domain/legal';
import { readConsentFromCookieString } from '@/lib/consent';

type Props = { ga4Id: string; metaPixelId: string };

type Win = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  fbq?: ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean };
  __ga4Ready?: boolean;
  __metaReady?: boolean;
};

const addScript = (src: string) => {
  const s = document.createElement('script');
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
};

/**
 * Tracking codes (SPEC 4.1): nothing is requested before the visitor agrees. Google Consent Mode v2
 * starts with every signal denied; GA4 loads after statistics or marketing consent, the Meta Pixel
 * after marketing consent. Withdrawing the consent sends the denied signals again.
 */
export function Tracking({ ga4Id, metaPixelId }: Props) {
  useEffect(() => {
    const w = window as Win;
    if (ga4Id && !w.gtag) {
      w.dataLayer = w.dataLayer ?? [];
      // gtag() must push the arguments object itself, as Google's own snippet does.
      w.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        w.dataLayer!.push(arguments);
      };
      w.gtag('consent', 'default', { ...CONSENT_DEFAULT, wait_for_update: 500 });
    }
    const apply = () => {
      const consent = readConsentFromCookieString(document.cookie);
      if (ga4Id && w.gtag) {
        w.gtag('consent', 'update', consentModeState(consent));
        if (
          !w.__ga4Ready &&
          (trackingAllowed(consent, 'statistics') || trackingAllowed(consent, 'marketing'))
        ) {
          w.__ga4Ready = true;
          addScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`);
          w.gtag('js', new Date());
          w.gtag('config', ga4Id);
        }
      }
      if (metaPixelId) {
        const marketing = trackingAllowed(consent, 'marketing');
        if (marketing && !w.__metaReady) {
          w.__metaReady = true;
          const fbq = function (...args: unknown[]) {
            (fbq.queue = fbq.queue ?? []).push(args);
          } as NonNullable<Win['fbq']>;
          w.fbq = fbq;
          addScript('https://connect.facebook.net/en_US/fbevents.js');
          w.fbq('init', metaPixelId);
          w.fbq('track', 'PageView');
        } else if (w.fbq && !marketing) w.fbq('consent', 'revoke');
        else if (w.fbq && marketing) w.fbq('consent', 'grant');
      }
    };
    apply();
    window.addEventListener('consent-changed', apply);
    return () => window.removeEventListener('consent-changed', apply);
  }, [ga4Id, metaPixelId]);
  return null;
}
