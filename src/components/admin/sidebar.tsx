'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAdminT } from '@/admin/i18n-client';
import type { NavGroup } from '@/admin/nav';
import { cn } from '@/lib/cn';
import { NAV_ICONS } from './nav-icons';

/** Grouped admin navigation: ink background on the active item (design-terv p12). */
export function SidebarNav({
  groups,
  ordersBadge,
  onNavigate,
}: {
  groups: NavGroup[];
  ordersBadge: number;
  onNavigate?: () => void;
}) {
  const t = useAdminT();
  const pathname = usePathname();
  const matches = (href: string) =>
    href === '/admin'
      ? pathname === '/admin'
      : pathname === href || pathname.startsWith(`${href}/`);
  const allHrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  // Nested pages (/admin/growth/ai under /admin/growth): only the most specific menu item is highlighted.
  const isActive = (href: string) =>
    matches(href) && !allHrefs.some((h) => h.length > href.length && matches(h));
  return (
    <nav aria-label={t('nav.main')} className="flex flex-col gap-4 px-3 py-4">
      {groups.map((g, i) => (
        <div key={g.key ?? i} className="flex flex-col gap-0.5">
          {g.key ? (
            <p className="px-3 pb-1 text-eyebrow text-text-muted">{t(`nav.${g.key}`)}</p>
          ) : null}
          {g.items.map((item) => {
            const Icon = NAV_ICONS[item.icon];
            const active = isActive(item.href);
            return (
              <Link
                key={item.key}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center gap-2.5 rounded-md px-3 text-body-sm',
                  active ? 'bg-primary text-surface' : 'text-text hover:bg-surface-sand',
                )}
              >
                {Icon ? <Icon aria-hidden strokeWidth={1.5} className="size-4 shrink-0" /> : null}
                <span className="flex-1 truncate">{t(`nav.${item.key}`)}</span>
                {item.key === 'orders' && ordersBadge > 0 ? (
                  <span className="rounded-pill bg-accent-clay px-1.5 text-caption font-semibold text-surface">
                    {ordersBadge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
