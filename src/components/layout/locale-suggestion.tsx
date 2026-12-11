'use client';

import { X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useParams } from 'next/navigation';
import { useClientValue } from '@/lib/use-client-value';
import { Link, usePathname } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';

const DISMISS_KEY = 'locale_suggestion_dismissed';

/** Discreet bar offering HU/EN when the browser language differs from the page (no automatic redirect). */
export function LocaleSuggestion() {
  const t = useTranslations('localeSuggestion');
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const params = useParams();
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
    <div className="border-b border-border-subtle bg-accent-pine-soft text-accent-pine">
      <div className="container-shop flex min-h-10 items-center justify-center gap-3 text-body-sm">
        <span lang={target}>{t(`${key}.text`)}</span>
        <Link
          lang={target}
          hrefLang={target}
          href={{ pathname, params } as unknown as React.ComponentProps<typeof Link>['href']}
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
  );
}
