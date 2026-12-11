'use client';

import { useTranslations } from 'next-intl';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { logoutAction } from '@/server/account/actions';
import { announceCartChange } from '@/lib/cart-count';

const ITEMS = [
  { href: '/account', key: 'overview', exact: true },
  { href: '/account/orders', key: 'orders' },
  { href: '/account/addresses', key: 'addresses' },
  { href: '/account/points', key: 'loyalty' },
  { href: '/account/favorites', key: 'favorites' },
  { href: '/account/settings', key: 'settings' },
] as const;

export function AccountNav({ loyalty = true }: { loyalty?: boolean }) {
  const t = useTranslations('account.nav');
  const pathname = usePathname();
  const router = useRouter();
  return (
    <nav aria-label={t('label')} className="flex flex-col gap-2">
      <ul className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0">
        {ITEMS.filter((item) => loyalty || item.key !== 'loyalty').map((item) => {
          const active = 'exact' in item ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-11 items-center rounded-md px-3 text-body-sm font-medium whitespace-nowrap',
                  active ? 'bg-surface-sand text-text' : 'text-text-muted hover:bg-surface-sand',
                )}
              >
                {t(item.key)}
              </Link>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={async () => {
          await logoutAction().catch(() => null);
          announceCartChange();
          router.replace('/');
          router.refresh();
        }}
        className="hidden h-11 items-center rounded-md px-3 text-left text-body-sm text-text-muted hover:bg-surface-sand lg:flex"
      >
        {t('logout')}
      </button>
    </nav>
  );
}

/** Sign-out for small screens, where the sidebar collapses to tabs. */
export function MobileLogout() {
  const t = useTranslations('account.nav');
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await logoutAction().catch(() => null);
        announceCartChange();
        router.replace('/');
        router.refresh();
      }}
      className="text-body-sm underline lg:hidden"
    >
      {t('logout')}
    </button>
  );
}
