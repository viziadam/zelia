'use client';

import * as Accordion from '@radix-ui/react-accordion';
import * as Dialog from '@radix-ui/react-dialog';
import { Heart, Menu, Minus, Plus, Truck, User, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { CategoryNode } from '@/data/categories';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { CategoryLink } from './category-link';
import { LanguageChips } from './language-switcher';
import { SearchForm } from './search-form';

const row = 'flex min-h-12 w-full items-center justify-between gap-4 text-left text-h4';

/** Full-screen drawer: search, accordion categories, account links, language chips. */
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
  const tn = useTranslations('nav');
  const tm = useTranslations('menu');
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label={t('menu')}
        className="inline-flex size-11 items-center justify-center rounded-md lg:hidden"
      >
        <Menu aria-hidden strokeWidth={1.5} className="size-6" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col bg-surface animate-[shop-slide-in-left_var(--duration-slow)_var(--ease-standard)]"
        >
          <div className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-border-subtle px-2">
            <Dialog.Close
              aria-label={t('closeMenu')}
              className="inline-flex size-11 items-center justify-center rounded-md"
            >
              <X aria-hidden strokeWidth={1.5} className="size-6" />
            </Dialog.Close>
            <Dialog.Title className="font-display text-[22px] leading-none font-medium tracking-wide uppercase">
              {brand}
            </Dialog.Title>
            <span />
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-8">
            <SearchForm className="my-4" onSubmitted={close} />
            <Accordion.Root type="single" collapsible className="border-t border-border-subtle">
              {tree.map((node) => (
                <Accordion.Item
                  key={node.key}
                  value={node.key}
                  className="group border-b border-border-subtle"
                >
                  <Accordion.Header asChild>
                    <h2>
                      <Accordion.Trigger className={row}>
                        {node.name}
                        <Plus
                          aria-hidden
                          strokeWidth={1.5}
                          className="size-5 group-data-[state=open]:hidden"
                        />
                        <Minus
                          aria-hidden
                          strokeWidth={1.5}
                          className="hidden size-5 group-data-[state=open]:block"
                        />
                      </Accordion.Trigger>
                    </h2>
                  </Accordion.Header>
                  <Accordion.Content className="pb-3">
                    <ul className="flex flex-col">
                      <li>
                        <CategoryLink
                          node={node}
                          onClick={close}
                          className="flex min-h-11 items-center pl-3 text-body-sm font-medium underline underline-offset-4"
                        >
                          {tm('seeAll', { name: node.name })}
                        </CategoryLink>
                      </li>
                      {node.children.map((child) => (
                        <li key={child.key}>
                          <CategoryLink
                            node={child}
                            onClick={close}
                            className="flex min-h-11 items-center pl-3 text-body-sm"
                          />
                        </li>
                      ))}
                    </ul>
                  </Accordion.Content>
                </Accordion.Item>
              ))}
              <div className="border-b border-border-subtle">
                <Link href="/promotions" onClick={close} className={`${row} text-accent-clay`}>
                  {tn('promotions')}
                </Link>
              </div>
            </Accordion.Root>
            <ul className="mt-6 flex flex-col text-body-sm">
              {[
                { href: '/account', icon: User, label: t('account') },
                { href: '/wishlist', icon: Heart, label: t('wishlist') },
              ].map(({ href, icon: Icon, label }) => (
                <li key={href}>
                  <Link
                    href={href as '/account'}
                    onClick={close}
                    className="flex min-h-11 items-center gap-3"
                  >
                    <Icon aria-hidden strokeWidth={1.5} className="size-5" />
                    {label}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href={{
                    pathname: '/pages/[slug]',
                    params: { slug: STATIC_PAGE_SLUGS.delivery[locale] },
                  }}
                  onClick={close}
                  className="flex min-h-11 items-center gap-3"
                >
                  <Truck aria-hidden strokeWidth={1.5} className="size-5" />
                  {tm('deliveryAndReturns')}
                </Link>
              </li>
            </ul>
            <div className="mt-6 border-t border-border-subtle pt-4">
              <LanguageChips />
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
