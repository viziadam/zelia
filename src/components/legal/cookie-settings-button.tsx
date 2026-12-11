'use client';

import { useTranslations } from 'next-intl';
import { CONSENT_OPEN_EVENT } from '@/components/layout/cookie-banner';

/** Reopens the cookie banner so the visitor can change or withdraw the choice at any time. */
export function CookieSettingsButton({ className }: { className?: string }) {
  const t = useTranslations('cookie');
  return (
    <button
      type="button"
      className={className}
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}
    >
      {t('reopen')}
    </button>
  );
}
