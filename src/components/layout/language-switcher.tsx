'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check, ChevronDown } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { cn } from '@/lib/cn';

/** Link target for "the same page in another locale" (not the home page). */
function useSwitchHref() {
  const pathname = usePathname();
  const params = useParams();
  return { pathname, params } as unknown as React.ComponentProps<typeof Link>['href'];
}

/** Desktop dropdown: "RO ▾". */
export function LanguageSwitcher() {
  const t = useTranslations('language');
  const locale = useLocale() as AppLocale;
  const href = useSwitchHref();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={t('change')}
        className="inline-flex h-9 items-center gap-1 rounded-md border border-border-subtle bg-surface px-2.5 text-caption font-semibold uppercase hover:border-border-control"
      >
        {locale}
        <ChevronDown aria-hidden strokeWidth={1.5} className="size-3.5" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-40 rounded-md border border-border-subtle bg-surface p-1 shadow-md"
        >
          {LOCALES.map((l) => (
            <DropdownMenu.Item key={l} asChild>
              <Link
                href={href}
                locale={l}
                lang={l}
                hrefLang={l}
                className={cn(
                  'flex min-h-10 items-center justify-between gap-3 rounded-sm px-3 text-body-sm outline-none data-[highlighted]:bg-surface-sand',
                  l === locale && 'font-semibold',
                )}
              >
                {t(l)}
                {l === locale ? <Check aria-hidden strokeWidth={2} className="size-4" /> : null}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Mobile drawer footer: RO / HU / EN chips. */
export function LanguageChips() {
  const t = useTranslations('menu');
  const tl = useTranslations('language');
  const locale = useLocale() as AppLocale;
  const href = useSwitchHref();
  return (
    <div className="flex items-center gap-3">
      <span className="text-caption text-text-muted">{t('language')}</span>
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={href}
          locale={l}
          lang={l}
          hrefLang={l}
          aria-label={tl(l)}
          aria-current={l === locale ? 'true' : undefined}
          className={cn(
            'inline-flex h-8 min-w-11 items-center justify-center rounded-pill border px-3 text-caption font-semibold uppercase',
            l === locale
              ? 'border-primary bg-primary text-surface'
              : 'border-border-subtle bg-surface',
          )}
        >
          {l}
        </Link>
      ))}
    </div>
  );
}
