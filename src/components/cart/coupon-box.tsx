'use client';

import { Tag, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatMoney, type Locale } from '@/domain/money';
import { useRouter } from '@/i18n/navigation';
import { applyCouponAction, removeCouponAction } from '@/server/cart/coupon-actions';

type Props = {
  coupon: { code: string; description: string; freeShipping: boolean } | null;
  /** The stored code stopped applying (expired, cart changed…): say why, then let the shopper decide. */
  problem: { code: string; reason: string; minCartBani?: number } | null;
};

/** Coupon code field in the cart summary: apply, see the result, remove. */
export function CouponBox({ coupon, problem }: Props) {
  const t = useTranslations('cart.coupon');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<{ reason: string; minCartBani?: number } | null>(null);
  const [pending, start] = useTransition();

  const message = (e: { reason: string; minCartBani?: number }) =>
    t(`reason.${e.reason}`, {
      amount: e.minCartBani != null ? formatMoney(e.minCartBani, locale) : '',
    });

  const apply = () =>
    start(async () => {
      const r = await applyCouponAction(locale, code);
      if (r.ok) {
        setCode('');
        setError(null);
        router.refresh();
      } else setError(r);
    });
  const remove = () =>
    start(async () => {
      await removeCouponAction();
      setError(null);
      router.refresh();
    });

  if (coupon)
    return (
      <div
        className="flex items-start justify-between gap-3 rounded-md bg-surface-sand p-3 text-body-sm"
        data-testid="coupon-applied"
      >
        <div className="flex items-start gap-2">
          <Tag aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">{t('applied', { code: coupon.code })}</p>
            {coupon.description ? (
              <p className="text-caption text-text-muted">{coupon.description}</p>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={remove}
          disabled={pending}
          aria-label={t('remove')}
          className="shrink-0 rounded p-1 text-text-muted hover:text-text"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (code.trim()) apply();
      }}
      className="flex flex-col gap-2"
      aria-label={t('title')}
    >
      <div className="flex items-end gap-2">
        <Input
          label={t('label')}
          name="coupon"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={40}
          className="flex-1"
        />
        <Button type="submit" variant="secondary" disabled={pending || !code.trim()}>
          {t('apply')}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="text-body-sm text-error" data-testid="coupon-error">
          {message(error)}
        </p>
      ) : problem ? (
        <p role="status" className="text-body-sm text-error" data-testid="coupon-problem">
          {t('problem', { code: problem.code })} {message(problem)}
        </p>
      ) : null}
    </form>
  );
}
