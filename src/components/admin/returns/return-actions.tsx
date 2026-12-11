'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import type { ReturnStatus } from '@/domain/rma';
import {
  changeReturnStatusAction,
  refundReturnAction,
  type ReturnActionResult,
} from '@/server/admin/returns-actions';

type Props = {
  id: string;
  /** Statuses the return can be moved to by hand. */
  transitions: ReturnStatus[];
  /** Set once the parcel is back and money can still be paid out. */
  refund: { amountInput: string; remainingInput: string; card: boolean } | null;
};

const section = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export function ReturnActions({ id, transitions, refund }: Props) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [amountError, setAmountError] = useState<string | undefined>();

  function run(call: () => Promise<ReturnActionResult>, okText: (r: ReturnActionResult) => string) {
    setMessage(null);
    setAmountError(undefined);
    start(async () => {
      const r = await call();
      if (r.ok) {
        setMessage({ tone: 'ok', text: okText(r) });
        router.refresh();
      } else {
        if (r.fields?.amount) setAmountError(t(`returns.fieldError.${r.fields.amount}`));
        setMessage({ tone: 'error', text: t(`returns.error.${r.code}`) });
      }
    });
  }

  function onRefund(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    if (!window.confirm(t('returns.refund.confirm', { amount: String(fd.get('amount')) }))) return;
    run(
      () => refundReturnAction(id, fd),
      (r) => t('returns.refund.done', { points: r.ok ? (r.pointsReverted ?? 0) : 0 }),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p
        role="status"
        aria-live="polite"
        data-testid="return-message"
        className={
          message
            ? `rounded-md px-3 py-2 text-body-sm ${message.tone === 'ok' ? 'bg-accent-pine-soft text-accent-pine' : 'bg-accent-clay-soft text-accent-clay-text'}`
            : 'sr-only'
        }
      >
        {message?.text}
      </p>

      <section className={section} aria-label={t('returns.actions.title')}>
        <h2 className="text-h5">{t('returns.actions.title')}</h2>
        {transitions.length === 0 && !refund ? (
          <p className="text-body-sm text-text-muted">{t('returns.actions.none')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {transitions.map((to) => (
              <Button
                key={to}
                variant={to === 'REJECTED' ? 'secondary' : 'primary'}
                disabled={pending}
                data-testid={`return-move-${to}`}
                onClick={() => {
                  if (to === 'REJECTED' && !window.confirm(t('returns.actions.confirmReject')))
                    return;
                  run(
                    () => changeReturnStatusAction(id, to),
                    () => t('returns.actions.moved', { status: t(`returns.status.${to}`) }),
                  );
                }}
              >
                {t(`returns.actions.${to}`)}
              </Button>
            ))}
          </div>
        )}
      </section>

      {refund ? (
        <section className={section} aria-label={t('returns.refund.title')}>
          <h2 className="text-h5">{t('returns.refund.title')}</h2>
          <p className="text-body-sm text-text-muted">
            {t(refund.card ? 'returns.refund.hintCard' : 'returns.refund.hintCod', {
              amount: refund.remainingInput,
            })}
          </p>
          <form onSubmit={onRefund} className="flex flex-wrap items-end gap-3">
            <Input
              label={t('returns.refund.amount')}
              name="amount"
              inputMode="decimal"
              defaultValue={refund.amountInput}
              error={amountError}
              className="w-44"
              required
            />
            <Button type="submit" variant="primary" loading={pending} data-testid="return-refund">
              {t('returns.refund.submit')}
            </Button>
          </form>
          <p className="text-caption text-text-muted">{t('returns.refund.pointsNote')}</p>
        </section>
      ) : null}
    </div>
  );
}
