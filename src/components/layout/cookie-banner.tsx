'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { useLocale } from 'next-intl';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import type { AppLocale } from '@/i18n/routing';
import { makeConsent, readConsentFromCookieString, serializeConsent } from '@/lib/consent';
import { useClientValue } from '@/lib/use-client-value';

/** Consent banner skeleton: only necessary cookies are on until the visitor chooses (full flow in S1.16). */
export function CookieBanner() {
  const t = useTranslations('cookie');
  const locale = useLocale() as AppLocale;
  const decided = useClientValue(
    () => readConsentFromCookieString(document.cookie) !== null,
    true,
    ['consent-changed'],
  );
  if (decided) return null;
  const choose = (all: boolean) => {
    document.cookie = serializeConsent(makeConsent(all, all));
    window.dispatchEvent(new Event('consent-changed'));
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
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => choose(true)}>
          {t('acceptAll')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => choose(false)}>
          {t('necessaryOnly')}
        </Button>
      </div>
    </section>
  );
}
