'use client';

import { Menu } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { CategoryNode } from '@/data/categories';
import type { AppLocale } from '@/i18n/routing';

// The drawer (dialog, accordion, search) is only downloaded when the menu is first opened.
const MobileMenuPanel = dynamic(
  () => import('./mobile-menu-panel').then((m) => m.MobileMenuPanel),
  { ssr: false },
);

/** The menu button; the full-screen drawer behind it loads on the first tap. */
export function MobileMenu({
  tree,
  brand,
  locale,
}: {
  tree: CategoryNode[];
  brand: string;
  locale: AppLocale;
}) {
  const t = useTranslations('header');
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={t('menu')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setMounted(true);
          setOpen(true);
        }}
        className="inline-flex size-11 items-center justify-center rounded-md lg:hidden"
      >
        <Menu aria-hidden strokeWidth={1.5} className="size-6" />
      </button>
      {mounted ? (
        <MobileMenuPanel
          tree={tree}
          brand={brand}
          locale={locale}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  );
}
