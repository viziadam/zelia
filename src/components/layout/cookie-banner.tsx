'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Link } from '@/i18n/navigation';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import type { AppLocale } from '@/i18n/routing';
import {
  makeConsent,
  readConsentFromCookieString,
  serializeConsent,
  type ConsentState,
} from '@/lib/consent';
import { useClientValue } from '@/lib/use-client-value';

/** Event that reopens the banner (footer link, cookie policy page). */
export const CONSENT_OPEN_EVENT = 'consent-open';

/**
 * Cookie consent (SPEC 4.1, 8.1): only the necessary cookies are on until the visitor chooses.
 * "Accept all" and "Only necessary" decide at once; "Settings" lets them pick statistics and
 * marketing. The decision goes into the cookie, the consent log and the Consent Mode signals.
 */
export function CookieBanner({ initialDecided = true }: { initialDecided?: boolean }) {
  const t = useTranslations('cookie');
  const locale = useLocale() as AppLocale;
  const decided = useClientValue(
    () => readConsentFromCookieString(document.cookie) !== null,
    initialDecided,
    ['consent-changed'],
  );
  const [reopened, setReopened] = useState(false);
  const [detail, setDetail] = useState(false);
  const [statistics, setStatistics] = useState(false);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const open = () => {
      const current: ConsentState | null = readConsentFromCookieString(document.cookie);
      setStatistics(current?.statistics ?? false);
      setMarketing(current?.marketing ?? false);
      setDetail(true);
      setReopened(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, open);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, open);
  }, []);

  if (decided && !reopened) return null;

  const choose = (stats: boolean, mark: boolean) => {
    document.cookie = serializeConsent(makeConsent(stats, mark));
    window.dispatchEvent(new Event('consent-changed'));
    void fetch('/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statistics: stats, marketing: mark, locale }),
      keepalive: true,
    }).catch(() => undefined);
    setReopened(false);
    setDetail(false);
  };

  return (
    <section
      role="dialog"
      aria-labelledby="cookie-title"
      className="fixed inset-x-3 bottom-3 z-50 rounded-lg border border-border-subtle bg-surface p-4 shadow-lg md:right-auto md:bottom-6 md:left-6 md:w-[26rem]"
    >
      <h2 id="cookie-title" className="text-h4">
        {t('title')}
      </h2>
      <p className="mt-1 text-body-sm text-text-muted">
        {t('text')}{' '}
        <Link
          href={{ pathname: '/pages/[slug]', params: { slug: STATIC_PAGE_SLUGS.cookies[locale] } }}
          className="text-accent-pine underline"
        >
          {t('policy')}
        </Link>
      </p>
      {detail ? (
        <div className="mt-3 flex flex-col gap-3" data-testid="cookie-details">
          <div>
            <Checkbox label={t('necessary')} checked disabled readOnly />
            <p className="ml-7 text-caption text-text-muted">{t('necessaryText')}</p>
          </div>
          <div>
            <Checkbox
              label={t('statistics')}
              name="statistics"
              checked={statistics}
              onChange={(e) => setStatistics(e.target.checked)}
            />
            <p className="ml-7 text-caption text-text-muted">{t('statisticsText')}</p>
          </div>
          <div>
            <Checkbox
              label={t('marketing')}
              name="marketing"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
            />
            <p className="ml-7 text-caption text-text-muted">{t('marketingText')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => choose(statistics, marketing)}>
              {t('save')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => choose(true, true)}>
              {t('acceptAll')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => choose(true, true)}>
            {t('acceptAll')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => choose(false, false)}>
            {t('necessaryOnly')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDetail(true)}>
            {t('settings')}
          </Button>
        </div>
      )}
    </section>
  );
}
