'use client';

import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { logoutAction, setAdminLocaleAction } from '@/server/admin-actions';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import type { AdminRole } from '@/domain/admin-permissions';
import { cn } from '@/lib/cn';

export function UserMenu({ name, email, role }: { name: string; email: string; role: AdminRole }) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  const item =
    'flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-sm px-3 text-body-sm outline-none data-[highlighted]:bg-surface-sand';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        // WCAG 2.5.3: the accessible name starts with the visible initials.
        aria-label={`${initials}: ${t('topbar.userMenu')}`}
        className="inline-flex size-9 items-center justify-center rounded-pill bg-surface-sand text-caption font-semibold"
      >
        {initials}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={8}
          className="z-50 min-w-56 rounded-md border border-border-subtle bg-surface p-1 shadow-md"
        >
          <div className="px-3 py-2">
            <p className="text-body-sm font-semibold">{name}</p>
            <p className="text-caption text-text-muted">{email}</p>
            <p className="text-caption text-text-muted">{t(`common.role.${role}`)}</p>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-border-subtle" />
          <DropdownMenu.Label className="px-3 pt-1 text-eyebrow text-text-muted">
            {t('common.language')}
          </DropdownMenu.Label>
          {(['hu', 'en'] as const).map((l) => (
            <DropdownMenu.Item
              key={l}
              className={cn(item, l === locale && 'font-semibold')}
              onSelect={() =>
                startTransition(async () => {
                  await setAdminLocaleAction(l);
                  router.refresh();
                })
              }
            >
              {t(`common.${l}`)}
              {l === locale ? <Check aria-hidden strokeWidth={2} className="size-4" /> : null}
            </DropdownMenu.Item>
          ))}
          <DropdownMenu.Separator className="my-1 h-px bg-border-subtle" />
          <DropdownMenu.Item
            className={item}
            onSelect={() => startTransition(() => logoutAction())}
          >
            {t('common.logout')}
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
