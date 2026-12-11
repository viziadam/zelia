'use client';

import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useClientValue } from '@/lib/use-client-value';
import { Link } from '@/i18n/navigation';
import { useSwitchHref } from './alternate-locales';
import type { AppLocale } from '@/i18n/routing';

const DISMISS_KEY = 'locale_suggestion_dismissed';

/** Discreet bar offering HU/EN when the browser language differs from the page (no automatic redirect). */
export function LocaleSuggestion() {
  const t = useTranslations('localeSuggestion');
  const locale = useLocale() as AppLocale;
  const switchHref = useSwitchHref();
  const preferred = useClientValue(
    () => {
      if (localStorage.getItem(DISMISS_KEY)) return '';
      return (
        navigator.languages
          ?.map((l) => l.slice(0, 2).toLowerCase())
          .find((l) => l === 'hu' || l === 'en') ?? ''
      );
    },
    '',
    ['locale-suggestion-dismissed'],
  );
  const target = locale === 'ro' && (preferred === 'hu' || preferred === 'en') ? preferred : null;
  if (!target) return null;
  const key = target;
  return (
    // Overlays the top bar instead of pushing the page down: it appears after hydration, and a late
    // 40 px shift counts as layout shift (CLS, Lighthouse).
    <div className="relative z-40 h-0">
      <div className="absolute inset-x-0 top-0 border-b border-border-subtle bg-accent-pine-soft text-accent-pine shadow-sm">
        <div className="container-shop flex min-h-10 items-center justify-center gap-3 text-body-sm">
          <span lang={target}>{t(`${key}.text`)}</span>
          <Link
            lang={target}
            hrefLang={target}
            href={switchHref(target)}
            locale={target}
            className="font-semibold underline underline-offset-2"
          >
            {t(`${key}.action`)}
          </Link>
          <button
            type="button"
            aria-label={t(`${key}.dismiss`)}
            onClick={() => {
              localStorage.setItem(DISMISS_KEY, '1');
              window.dispatchEvent(new Event('locale-suggestion-dismissed'));
            }}
            className="-mr-2 inline-flex size-10 items-center justify-center"
          >
            <X aria-hidden strokeWidth={1.5} className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
