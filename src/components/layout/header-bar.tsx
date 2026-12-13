'use client';

import { Heart, Search, ShoppingBag, User } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { CategoryNode } from '@/data/categories';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { CART_CHANGED_EVENT, readCartCount } from '@/lib/cart-count';
import { useClientValue } from '@/lib/use-client-value';
import { useDesktop } from '@/lib/use-desktop';
import { LanguageSwitcherShell } from './language-switcher-shell';
import { Logo } from './logo';
import { MegaMenuStatic } from './mega-menu-static';
import { MobileMenu } from './mobile-menu';

// Desktop-only parts: their code is downloaded after the first paint, and only on a desktop-sized screen.
// Until then the server-rendered look-alike (links, a search link, the language button) is on screen.
const MegaMenu = lazy(() => import('./mega-menu').then((m) => ({ default: m.MegaMenu })));
const SearchForm = lazy(() => import('./search-form').then((m) => ({ default: m.SearchForm })));
const LanguageSwitcher = lazy(() =>
  import('./language-switcher').then((m) => ({ default: m.LanguageSwitcher })),
);

/** A search box look-alike that is a plain link to the results page (works before any JS has loaded). */
function SearchShell({ className }: { className?: string }) {
  const t = useTranslations('header');
  return (
    <Link
      href="/search"
      className={cn(
        'relative h-10 items-center rounded-md border border-border-control bg-surface pl-9 text-body-sm text-text-muted',
        className,
      )}
    >
      <Search
        aria-hidden
        strokeWidth={1.5}
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      {t('searchPlaceholder')}
    </Link>
  );
}

const iconBtn = 'relative size-11 items-center justify-center rounded-md hover:bg-surface-sand';

/** Sticky header: 72 px on desktop, 56 px on mobile and after scrolling (compact, with a soft shadow). */
export function HeaderBar({
  brand,
  homeLabel,
  tree,
}: {
  brand: string;
  homeLabel: string;
  tree: CategoryNode[];
}) {
  const t = useTranslations('header');
  const cartCount = useClientValue(readCartCount, 0, [CART_CHANGED_EVENT]);
  const locale = useLocale() as AppLocale;
  const desktop = useDesktop();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const onScroll = () => setCompact(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'sticky top-0 z-30 border-b border-border-subtle bg-surface transition-shadow duration-base',
        compact && 'shadow-sm',
      )}
    >
      <div
        className={cn(
          'container-shop grid grid-cols-[1fr_auto_1fr] items-center gap-4 transition-[height] duration-base ease-standard',
          'h-14 lg:flex lg:justify-between',
          compact ? 'lg:h-14' : 'lg:h-18',
        )}
      >
        <MobileMenu tree={tree} brand={brand} locale={locale} />
        <Logo
          brand={brand}
          label={homeLabel}
          className="justify-self-center lg:justify-self-start"
        />
        <div className="hidden lg:block lg:flex-1">
          {desktop ? (
            <Suspense fallback={<MegaMenuStatic tree={tree} />}>
              <MegaMenu tree={tree} />
            </Suspense>
          ) : (
            <MegaMenuStatic tree={tree} />
          )}
        </div>
        <div className="flex items-center justify-self-end">
          {desktop ? (
            <Suspense fallback={<SearchShell className="mr-3 hidden w-64 lg:flex" />}>
              <SearchForm className="mr-3 hidden w-64 lg:block" />
            </Suspense>
          ) : (
            <SearchShell className="mr-3 hidden w-64 lg:flex" />
          )}
          <Link
            href="/search"
            aria-label={t('search')}
            className={cn(iconBtn, 'inline-flex lg:hidden')}
          >
            <Search aria-hidden strokeWidth={1.5} className="size-5" />
          </Link>
          <div className="mr-1 hidden lg:block">
            {desktop ? (
              <Suspense fallback={<LanguageSwitcherShell />}>
                <LanguageSwitcher />
              </Suspense>
            ) : (
              <LanguageSwitcherShell />
            )}
          </div>
          <Link
            href="/account"
            aria-label={t('account')}
            className={cn(iconBtn, 'hidden lg:inline-flex')}
          >
            <User aria-hidden strokeWidth={1.5} className="size-5" />
          </Link>
          <Link
            href="/wishlist"
            aria-label={t('wishlist')}
            className={cn(iconBtn, 'hidden lg:inline-flex')}
          >
            <Heart aria-hidden strokeWidth={1.5} className="size-5" />
          </Link>
          <Link
            href="/cart"
            aria-label={t('cartCount', { count: cartCount })}
            className={cn(iconBtn, 'inline-flex')}
          >
            <ShoppingBag aria-hidden strokeWidth={1.5} className="size-5" />
            {cartCount > 0 ? (
              <span
                aria-hidden
                className="absolute top-1 right-0.5 inline-flex min-w-4 items-center justify-center rounded-pill bg-accent-clay px-1 text-[10px] leading-4 font-semibold text-surface"
              >
                {cartCount}
              </span>
            ) : null}
          </Link>
        </div>
      </div>
    </header>
  );
}
