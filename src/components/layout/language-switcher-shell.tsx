import { ChevronDown } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { AppLocale } from '@/i18n/routing';

/** The "RO ▾" button as it looks before the dropdown (a Radix menu) has loaded. */
export function LanguageSwitcherShell() {
  const t = useTranslations('language');
  const locale = useLocale() as AppLocale;
  return (
    <button
      type="button"
      aria-label={`${locale.toUpperCase()}: ${t('change')}`}
      className="inline-flex h-9 items-center gap-1 rounded-md border border-border-subtle bg-surface px-2.5 text-caption font-semibold uppercase hover:border-border-control"
    >
      {locale}
      <ChevronDown aria-hidden strokeWidth={1.5} className="size-3.5" />
    </button>
  );
}
