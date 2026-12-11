'use client';

import { ChevronDown } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import type { CategoryNode } from '@/data/categories';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { CategoryLink } from './category-link';

const navLink =
  'inline-flex h-11 items-center px-3 text-body-sm font-medium hover:underline underline-offset-8 decoration-2';

/**
 * Desktop navigation. Top-level items are links; a chevron button opens the mega panel with the
 * 2nd/3rd category level and a featured card. Hover, focus and Escape are supported.
 */
export function MegaMenu({ tree }: { tree: CategoryNode[] }) {
  const t = useTranslations('nav');
  const tm = useTranslations('menu');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpenKey(null);
    const onDown = (e: MouseEvent) =>
      root.current && !root.current.contains(e.target as Node) && setOpenKey(null);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, []);

  const open = tree.find((n) => n.key === openKey) ?? null;

  return (
    <div ref={root} className="relative hidden lg:block" onMouseLeave={() => setOpenKey(null)}>
      <nav aria-label={t('main')} className="flex items-center">
        {tree.map((node) => (
          <div
            key={node.key}
            className="flex items-center"
            onMouseEnter={() => setOpenKey(node.key)}
          >
            <CategoryLink
              node={node}
              className={cn(navLink, openKey === node.key && 'underline')}
              onFocus={() => setOpenKey(node.key)}
            />
            {node.children.length ? (
              <button
                type="button"
                aria-expanded={openKey === node.key}
                aria-controls={`${panelId}-${node.key}`}
                aria-label={t('toggleSubmenu', { name: node.name })}
                onClick={() => setOpenKey(openKey === node.key ? null : node.key)}
                className="-ml-2 inline-flex size-8 items-center justify-center rounded-md"
              >
                <ChevronDown
                  aria-hidden
                  strokeWidth={1.5}
                  className={cn(
                    'size-3.5 transition-transform duration-fast',
                    openKey === node.key && 'rotate-180',
                  )}
                />
              </button>
            ) : null}
          </div>
        ))}
        <Link
          href="/promotions"
          className={cn(navLink, 'text-accent-clay')}
          onMouseEnter={() => setOpenKey(null)}
        >
          {t('promotions')}
        </Link>
      </nav>
      {open && open.children.length ? (
        <div
          id={`${panelId}-${open.key}`}
          className="absolute top-full left-0 z-40 mt-0 w-[min(56rem,calc(100vw-4rem))] rounded-b-lg border border-t-0 border-border-subtle bg-surface p-6 shadow-md"
        >
          <div className="grid grid-cols-[1fr_16rem] gap-8">
            <ul className="grid grid-cols-2 gap-x-8 gap-y-5">
              {open.children.map((child) => (
                <li key={child.key}>
                  <CategoryLink
                    node={child}
                    className="text-h4 hover:underline"
                    onClick={() => setOpenKey(null)}
                  />
                  {child.children.length ? (
                    <ul className="mt-1.5 flex flex-col">
                      {child.children.map((leaf) => (
                        <li key={leaf.key}>
                          <CategoryLink
                            node={leaf}
                            className="inline-block py-1 text-body-sm text-text-muted hover:text-text hover:underline"
                            onClick={() => setOpenKey(null)}
                          />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
              <li className="col-span-2">
                <CategoryLink
                  node={open}
                  className="text-body-sm font-medium underline underline-offset-4"
                  onClick={() => setOpenKey(null)}
                >
                  {tm('seeAll', { name: open.name })}
                </CategoryLink>
              </li>
            </ul>
            <Link
              href="/promotions"
              onClick={() => setOpenKey(null)}
              className="group flex flex-col gap-2 text-body-sm"
            >
              <span className="relative block aspect-[4/5] overflow-hidden rounded-lg bg-accent-pine-soft p-[18%]">
                <PlaceholderImage
                  kind={open.key === 'travel' ? 'suitcase' : 'bag'}
                  className="text-accent-pine/60"
                />
              </span>
              <span className="text-eyebrow text-text-muted">{tm('featuredEyebrow')}</span>
              <span className="text-h3 group-hover:underline">{tm('featuredTitle')}</span>
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
