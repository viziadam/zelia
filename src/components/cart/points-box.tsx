'use client';

import { Gift, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatMoney, type Locale } from '@/domain/money';
import { Link, useRouter } from '@/i18n/navigation';
import { setPointsAction } from '@/server/cart/points-actions';

export type PointsBoxData = {
  signedIn: boolean;
  availablePoints: number;
  pendingPoints: number;
  appliedPoints: number;
  minPoints: number;
  maxPoints: number;
  pointValueBani: number;
  earnPoints: number;
};

/** Loyalty points in the cart summary: what the shopper earns, and (signed in) how many points to pay with. */
export function PointsBox({ data }: { data: PointsBoxData }) {
  const t = useTranslations('cart.points');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [value, setValue] = useState(String(data.maxPoints || ''));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const money = (points: number) => formatMoney(points * data.pointValueBani, locale);

  const save = (n: number) =>
    start(async () => {
      const r = await setPointsAction(locale, n);
      if (r.ok) {
        setError(null);
        router.refresh();
      } else setError(r.reason);
    });

  if (!data.signedIn)
    return (
      <p className="rounded-md bg-surface-sand p-3 text-body-sm" data-testid="points-guest">
        <Gift aria-hidden className="mr-2 inline size-4" />
        {data.earnPoints > 0 ? t('guestEarn', { points: data.earnPoints }) : null}{' '}
        <Link href="/account/login" className="underline underline-offset-4">
          {t('guestLogin')}
        </Link>
      </p>
    );

  if (data.appliedPoints > 0)
    return (
      <div
        className="flex items-start justify-between gap-3 rounded-md bg-surface-sand p-3 text-body-sm"
        data-testid="points-applied"
      >
        <div className="flex items-start gap-2">
          <Gift aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">
              {t('applied', { points: data.appliedPoints, amount: money(data.appliedPoints) })}
            </p>
            {data.earnPoints > 0 ? (
              <p className="text-caption text-text-muted">
                {t('earn', { points: data.earnPoints })}
              </p>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={() => save(0)}
          disabled={pending}
          aria-label={t('remove')}
          className="shrink-0 rounded p-1 text-text-muted hover:text-text"
        >
          <X aria-hidden className="size-4" />
        </button>
      </div>
    );

  return (
    <div className="flex flex-col gap-2" data-testid="points-box">
      <p className="text-body-sm">
        <Gift aria-hidden className="mr-2 inline size-4" />
        {t('balance', { points: data.availablePoints, amount: money(data.availablePoints) })}
        {data.pendingPoints > 0 ? (
          <span className="block text-caption text-text-muted">
            {t('pending', { points: data.pendingPoints })}
          </span>
        ) : null}
        {data.earnPoints > 0 ? (
          <span className="block text-caption text-text-muted">
            {t('earn', { points: data.earnPoints })}
          </span>
        ) : null}
      </p>
      {data.maxPoints > 0 ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const n = Number(value);
            if (Number.isInteger(n) && n > 0) save(n);
            else setError('invalid');
          }}
          noValidate
          className="flex items-end gap-2"
          aria-label={t('title')}
        >
          <Input
            label={t('label')}
            name="points"
            type="number"
            inputMode="numeric"
            min={data.minPoints}
            max={data.maxPoints}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            hint={t('range', { min: data.minPoints, max: data.maxPoints })}
            className="flex-1"
          />
          <Button type="submit" variant="secondary" disabled={pending}>
            {t('apply')}
          </Button>
        </form>
      ) : data.availablePoints > 0 ? (
        <p className="text-caption text-text-muted" data-testid="points-unavailable">
          {t('notEnough', { min: data.minPoints })}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-body-sm text-error" data-testid="points-error">
          {t(`reason.${error}`, { min: data.minPoints, max: data.maxPoints })}
        </p>
      ) : null}
    </div>
  );
}
