'use client';

import { Heart } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { QuantityStepper } from '@/components/shop/quantity-stepper';
import { Button } from '@/components/ui/button';
import { Price } from '@/components/ui/price';
import type { Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';
import { announceCartChange } from '@/lib/cart-count';
import { addToCartAction } from '@/server/cart/actions';

type Props = {
  productId: string;
  priceBani: number;
  compareAtBani: number | null;
  /** Sellable quantity; caps the stepper. */
  available: number;
};

/**
 * Quantity, "Add to cart" and wishlist, plus the sticky mobile bar with price and button.
 * TODO(S1.9): the wishlist heart is wired in the account slice.
 */
export function BuyBox({ productId, priceBani, compareAtBani, available }: Props) {
  const t = useTranslations('product');
  const locale = useLocale() as Locale;
  const [qty, setQty] = useState(1);
  const soldOut = available <= 0;
  const [pending, start] = useTransition();
  const [feedback, setFeedback] = useState<'added' | 'limited' | 'error' | null>(null);
  const add = () =>
    start(async () => {
      const res = await addToCartAction(locale, productId, qty).catch(() => null);
      if (!res || (res.status !== 'added' && res.status !== 'limited')) {
        setFeedback('error');
        return;
      }
      announceCartChange();
      setFeedback(res.status);
    });
  return (
    <>
      <div className="flex items-stretch gap-3">
        {soldOut ? null : (
          <QuantityStepper
            label={t('quantity.label')}
            decreaseLabel={t('quantity.decrease')}
            increaseLabel={t('quantity.increase')}
            max={Math.min(99, available)}
            onChange={setQty}
          />
        )}
        <div className="hidden flex-1 md:block">
          <Button size="lg" disabled={soldOut || pending} onClick={add} className="w-full">
            {soldOut ? t('soldOut') : t('addToCart')}
          </Button>
        </div>
        {/* Mobile: the sticky bar below carries the button */}
        <div className="flex-1 md:hidden" aria-hidden />
        <button
          type="button"
          aria-label={t('wishlist')}
          className="inline-flex size-13 shrink-0 items-center justify-center rounded-md border border-border-control bg-surface"
        >
          <Heart aria-hidden strokeWidth={1.5} className="size-5" />
        </button>
      </div>

      <div role="status" className="empty:hidden">
        {feedback ? (
          <p
            className={
              feedback === 'error'
                ? 'text-body-sm text-error'
                : 'flex flex-wrap items-center gap-x-3 text-body-sm text-success'
            }
          >
            {t(`cart.${feedback}`)}
            {feedback !== 'error' ? (
              <Link href="/cart" className="font-medium text-primary underline">
                {t('cart.view')}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>

      <div
        role="region"
        aria-label={t('stickyLabel')}
        className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border-subtle bg-surface px-4 py-3 md:hidden"
      >
        <Price amount={priceBani} compareAt={compareAtBani} locale={locale} />
        <Button disabled={soldOut || pending} onClick={add} className="flex-1 max-w-56">
          {soldOut ? t('soldOut') : t('addToCart')}
        </Button>
      </div>
    </>
  );
}
