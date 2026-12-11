'use client';

import Image from 'next/image';
import { Heart, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { QuantityStepper } from '@/components/shop/quantity-stepper';
import { Price } from '@/components/ui/price';
import { formatMoney, type Locale } from '@/domain/money';
import { Link, useRouter } from '@/i18n/navigation';
import { announceCartChange } from '@/lib/cart-count';
import { cn } from '@/lib/cn';
import { moveToFavoritesAction } from '@/server/account/actions';
import { setQuantityAction } from '@/server/cart/actions';
import type { CartViewLine } from '@/server/cart/cart';

/** The cart's line items: quantity stepper and remove; every change re-renders the server totals. */
export function CartLines({ lines }: { lines: CartViewLine[] }) {
  const t = useTranslations('cart');
  const tf = useTranslations('account.favorite');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [loginHint, setLoginHint] = useState<string | null>(null);

  const change = (productId: string, quantity: number) =>
    start(async () => {
      await setQuantityAction(productId, quantity);
      announceCartChange();
      router.refresh();
    });

  const moveToFavorites = (productId: string) =>
    start(async () => {
      const res = await moveToFavoritesAction(productId).catch(() => null);
      if (res?.status === 'login_required') {
        setLoginHint(productId);
        return;
      }
      announceCartChange();
      router.refresh();
    });

  return (
    <ul
      aria-busy={pending}
      className={cn(
        'divide-y divide-border-subtle border-y border-border-subtle',
        pending && 'opacity-60',
      )}
    >
      {lines.map((l) => {
        const href = { pathname: '/p/[slug]', params: { slug: l.slug } } as never;
        return (
          <li key={l.productId} className="flex gap-4 py-5">
            <Link
              href={href}
              className="relative block aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-md bg-surface-sand sm:w-28"
              tabIndex={-1}
              aria-hidden
            >
              {l.imageUrl ? (
                <Image
                  src={l.imageUrl}
                  alt=""
                  fill
                  sizes="112px"
                  unoptimized={l.imageUrl.endsWith('.svg')}
                  className="object-contain"
                />
              ) : (
                <PlaceholderImage kind="bag" />
              )}
            </Link>
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-eyebrow text-text-muted">{l.brand}</p>
                  <Link href={href} className="text-body font-medium hover:underline">
                    {l.name}
                  </Link>
                  {l.variant ? <p className="text-body-sm text-text-muted">{l.variant}</p> : null}
                </div>
                <p className="shrink-0 text-right">
                  <Price
                    amount={l.unitPriceBani * Math.max(1, l.effectiveQuantity)}
                    compareAt={
                      l.compareAtBani != null
                        ? l.compareAtBani * Math.max(1, l.effectiveQuantity)
                        : null
                    }
                    locale={locale}
                  />
                </p>
              </div>
              {l.issue ? (
                <p role="alert" className="text-body-sm text-error">
                  {l.issue === 'out_of_stock'
                    ? t('issue.out_of_stock')
                    : t('issue.quantity_reduced', { count: l.available })}
                </p>
              ) : null}
              <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2">
                {l.issue === 'out_of_stock' ? null : (
                  <QuantityStepper
                    key={`${l.productId}-${l.effectiveQuantity}`}
                    label={t('line.quantity', { name: l.name })}
                    decreaseLabel={t('line.decrease')}
                    increaseLabel={t('line.increase')}
                    defaultValue={Math.max(1, l.effectiveQuantity)}
                    max={Math.min(99, l.available)}
                    onChange={(q) => change(l.productId, q)}
                  />
                )}
                {l.effectiveQuantity > 1 ? (
                  <span className="text-caption text-text-muted">
                    {t('line.each', { price: formatMoney(l.unitPriceBani, locale) })}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => change(l.productId, 0)}
                  aria-label={t('line.removeLabel', { name: l.name })}
                  className="inline-flex min-h-11 items-center gap-1.5 text-body-sm text-text-muted underline-offset-2 hover:text-text hover:underline"
                >
                  <Trash2 aria-hidden strokeWidth={1.5} className="size-4" />
                  {t('line.remove')}
                </button>
                <button
                  type="button"
                  onClick={() => moveToFavorites(l.productId)}
                  className="inline-flex min-h-11 items-center gap-1.5 text-body-sm text-text-muted underline-offset-2 hover:text-text hover:underline"
                >
                  <Heart aria-hidden strokeWidth={1.5} className="size-4" />
                  {t('line.moveToFavorites')}
                </button>
                {loginHint === l.productId ? (
                  <p role="alert" className="basis-full text-body-sm text-text-muted">
                    {tf('loginRequired')}{' '}
                    <Link href="/account/login" className="underline">
                      {tf('login')}
                    </Link>
                  </p>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
