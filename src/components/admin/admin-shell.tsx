'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { Bell, Menu, Search, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import type { NavGroup } from '@/admin/nav';
import type { AdminRole } from '@/domain/admin-permissions';
import { SidebarNav } from './sidebar';
import { UserMenu } from './user-menu';

type Props = {
  brand: string;
  groups: NavGroup[];
  ordersBadge: number;
  user: { name: string; email: string; role: AdminRole };
  children: ReactNode;
};

/** Admin layout: 240 px sidebar (drawer on small screens), top bar with search, notifications and the user menu. */
export function AdminShell({ brand, groups, ordersBadge, user, children }: Props) {
  const t = useAdminT();
  const [open, setOpen] = useState(false);
  const logo = (
    <p className="flex h-14 items-center gap-2 px-6">
      <span className="font-display text-[20px] leading-none font-medium tracking-wide uppercase">
        {brand}
      </span>
      <span className="text-caption text-text-muted">admin</span>
    </p>
  );
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_1fr]">
      <a
        href="#admin-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-3 focus:py-2"
      >
        {t('common.skipToContent')}
      </a>
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r border-border-subtle bg-surface lg:block">
        {logo}
        <SidebarNav groups={groups} ordersBadge={ordersBadge} />
      </aside>
      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border-subtle bg-surface px-4">
          <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger
              aria-label={t('topbar.openMenu')}
              className="inline-flex size-10 items-center justify-center rounded-md lg:hidden"
            >
              <Menu aria-hidden strokeWidth={1.5} className="size-5" />
            </Dialog.Trigger>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-primary/40" />
              <Dialog.Content
                aria-describedby={undefined}
                className="fixed inset-y-0 left-0 z-50 w-[min(90vw,18rem)] overflow-y-auto bg-surface shadow-lg"
              >
                <Dialog.Title className="sr-only">{t('nav.main')}</Dialog.Title>
                <div className="flex items-center justify-between">
                  {logo}
                  <Dialog.Close
                    aria-label={t('topbar.closeMenu')}
                    className="mr-2 inline-flex size-10 items-center justify-center rounded-md"
                  >
                    <X aria-hidden strokeWidth={1.5} className="size-5" />
                  </Dialog.Close>
                </div>
                <SidebarNav
                  groups={groups}
                  ordersBadge={ordersBadge}
                  onNavigate={() => setOpen(false)}
                />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
          <div className="relative ml-auto hidden max-w-md flex-1 sm:block">
            <Search
              aria-hidden
              strokeWidth={1.5}
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted"
            />
            {/* TODO: global search (products, orders, customers) once the admin lists exist (S1.10, S1.13) */}
            <input
              type="search"
              disabled
              aria-label={t('topbar.search')}
              title={t('topbar.searchSoon')}
              placeholder={t('topbar.search')}
              className="h-9 w-full rounded-md border border-border-control bg-surface pr-3 pl-9 text-body-sm placeholder:text-text-muted disabled:cursor-not-allowed"
            />
          </div>
          <div className="ml-auto flex items-center gap-1 sm:ml-0">
            <button
              type="button"
              aria-label={t('topbar.notifications')}
              title={t('topbar.noNotifications')}
              className="inline-flex size-9 items-center justify-center rounded-md hover:bg-surface-sand"
            >
              <Bell aria-hidden strokeWidth={1.5} className="size-5" />
            </button>
            <UserMenu {...user} />
          </div>
        </header>
        <main id="admin-content" className="flex-1 p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
