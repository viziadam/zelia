'use client';

import { Search } from 'lucide-react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { formatMoney, type Locale } from '@/domain/money';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { suggestSearch } from '@/server/catalog/actions';
import type { Suggestions } from '@/server/catalog/search';

const MIN_CHARS = 2;
const DEBOUNCE_MS = 200;

type Option =
  | { kind: 'category'; id: string; label: string; href: React.ComponentProps<typeof Link>['href'] }
  | {
      kind: 'product';
      id: string;
      label: string;
      brand: string;
      priceBani: number;
      imageUrl: string | null;
      href: React.ComponentProps<typeof Link>['href'];
    };

/** Header/menu search box with instant suggestions (SPEC 4.8); Enter submits to the results page. */
export function SearchForm({
  className,
  onSubmitted,
}: {
  className?: string;
  onSubmitted?: () => void;
}) {
  const t = useTranslations('header');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const uid = useId();
  const listId = `${uid}-list`;
  const [q, setQ] = useState('');
  const [data, setData] = useState<{ query: string; result: Suggestions } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef('');

  const query = q.trim();
  const result = data && data.query === query ? data.result : null;
  const options: Option[] = result
    ? [
        ...result.categories.map((c): Option => ({
          kind: 'category',
          id: `c-${c.key}`,
          label: c.name,
          href: { pathname: '/[...path]', params: { path: c.path } } as never,
        })),
        ...result.products.map((p): Option => ({
          kind: 'product',
          id: `p-${p.id}`,
          label: p.name,
          brand: p.brand,
          priceBani: p.priceBani,
          imageUrl: p.imageUrl,
          href: p.href as never,
        })),
      ]
    : [];
  const showPanel = open && query.length >= MIN_CHARS;

  const onChange = (value: string) => {
    setQ(value);
    setActive(-1);
    setOpen(true);
    if (timer.current) clearTimeout(timer.current);
    const next = value.trim();
    latest.current = next;
    if (next.length < MIN_CHARS) return;
    timer.current = setTimeout(async () => {
      const res = await suggestSearch(locale, next).catch(() => null);
      // Ignore answers to an older query.
      if (res && latest.current === next) setData({ query: next, result: res });
    }, DEBOUNCE_MS);
  };

  const goToResults = () => {
    if (!query) return;
    setOpen(false);
    router.push({ pathname: '/search', query: { q: query } });
    onSubmitted?.();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const chosen = options[active];
    if (chosen) {
      setOpen(false);
      router.push(chosen.href as never);
      onSubmitted?.();
    } else goToResults();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault(); // keep the typed text (browsers clear type=search on Escape)
      setOpen(false);
      setActive(-1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!options.length) return;
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => ((a + 1 + step + options.length + 1) % (options.length + 1)) - 1);
    }
  };

  const optionClasses = (i: number) =>
    cn(
      'flex items-center gap-3 px-3 py-2 text-body-sm hover:bg-surface-sand',
      active === i && 'bg-surface-sand',
    );
  const categories = options.filter((o) => o.kind === 'category');
  const products = options.filter((o) => o.kind === 'product');

  return (
    <form
      role="search"
      onSubmit={submit}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      className={cn('relative', className)}
    >
      <label htmlFor={`${uid}-input`} className="sr-only">
        {t('search')}
      </label>
      <Search
        aria-hidden
        strokeWidth={1.5}
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-muted"
      />
      <input
        id={`${uid}-input`}
        type="search"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${uid}-opt-${active}` : undefined}
        autoComplete="off"
        value={q}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={t('searchPlaceholder')}
        enterKeyHint="search"
        className="h-10 w-full rounded-md border border-border-control bg-surface pr-3 pl-9 text-body-sm placeholder:text-text-muted"
      />
      <div
        hidden={!showPanel}
        className="absolute top-full right-0 left-0 z-40 mt-1 min-w-72 overflow-hidden rounded-md border border-border-subtle bg-surface shadow-lg lg:right-auto lg:min-w-96"
      >
        {showPanel && result && options.length === 0 ? (
          <p role="status" className="px-3 py-3 text-body-sm text-text-muted">
            {t('suggestions.none', { query })}
          </p>
        ) : null}
        <div id={listId} role="listbox" aria-label={t('suggestions.label')}>
          {categories.length ? (
            <>
              <p aria-hidden className="px-3 pt-3 text-eyebrow text-text-muted">
                {t('suggestions.categories')}
              </p>
              {categories.map((o) => {
                const i = options.indexOf(o);
                return (
                  <Link
                    key={o.id}
                    id={`${uid}-opt-${i}`}
                    role="option"
                    aria-selected={active === i}
                    href={o.href}
                    onClick={() => {
                      setOpen(false);
                      onSubmitted?.();
                    }}
                    className={optionClasses(i)}
                  >
                    {o.label}
                  </Link>
                );
              })}
            </>
          ) : null}
          {products.length ? (
            <>
              <p aria-hidden className="px-3 pt-3 text-eyebrow text-text-muted">
                {t('suggestions.products')}
              </p>
              {products.map((o) => {
                if (o.kind !== 'product') return null;
                const i = options.indexOf(o);
                return (
                  <Link
                    key={o.id}
                    id={`${uid}-opt-${i}`}
                    role="option"
                    aria-selected={active === i}
                    href={o.href}
                    onClick={() => {
                      setOpen(false);
                      onSubmitted?.();
                    }}
                    className={optionClasses(i)}
                  >
                    <span className="relative size-10 shrink-0 overflow-hidden rounded-sm bg-surface-sand">
                      {o.imageUrl ? (
                        <Image
                          src={o.imageUrl}
                          alt=""
                          fill
                          sizes="40px"
                          unoptimized={o.imageUrl.endsWith('.svg')}
                          className="object-contain"
                        />
                      ) : (
                        <PlaceholderImage kind="bag" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{o.label}</span>
                      <span className="block text-caption text-text-muted">{o.brand}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      {formatMoney(o.priceBani, locale)}
                    </span>
                  </Link>
                );
              })}
            </>
          ) : null}
        </div>
        {result && options.length ? (
          <button
            type="button"
            onClick={goToResults}
            className="w-full border-t border-border-subtle px-3 py-3 text-left text-body-sm font-medium text-primary hover:bg-surface-sand"
          >
            {t('suggestions.all', { query })}
          </button>
        ) : null}
      </div>
    </form>
  );
}
