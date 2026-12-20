'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button, Input } from '@/components/ui';
import type { OrderStatus } from '@/domain/order-state';
import {
  changeStatusAction,
  refundAction,
  resendEmailAction,
  saveNoteAction,
  updateTrackingAction,
  type OrderActionResult,
} from '@/server/admin/orders-actions';

export type OrderActionsProps = {
  id: string;
  status: OrderStatus;
  transitions: OrderStatus[];
  tracking: { number: string; carrier: string; url: string };
  refundable: number;
  /** Refundable amount formatted for the input ("129,99"). */
  refundableInput: string;
  refundTodo: boolean;
  /** Paid by card and still refundable: cancelling will ask whether to refund. */
  cardPaid: boolean;
  resend: ('order_confirmation' | 'order_shipped' | 'order_cancelled')[];
  note: string;
};

type Message = { tone: 'ok' | 'error'; text: string };

const section = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export function OrderActions(p: OrderActionsProps) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<Message | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [shipping, setShipping] = useState(false);

  function run(call: () => Promise<OrderActionResult>, okText: string, after?: () => void) {
    setMessage(null);
    setFields({});
    start(async () => {
      const r = await call();
      if (r.ok) {
        const mail = r.email ? ` ${t(`orders.emailResult.${r.email}`)}` : '';
        setMessage({ tone: 'ok', text: okText + mail });
        after?.();
        router.refresh();
      } else {
        setFields(r.fields ?? {});
        setMessage({ tone: 'error', text: t(`orders.error.${r.code}`) });
      }
    });
  }

  function move(to: OrderStatus, formData: FormData) {
    if (
      to === 'CANCELLED' &&
      !window.confirm(t(p.cardPaid ? 'orders.confirmCancelPaid' : 'orders.confirmCancel'))
    )
      return;
    run(
      () => changeStatusAction(p.id, to, formData),
      t('orders.moved', { status: t(`orders.status.${to}`) }),
      () => setShipping(false),
    );
  }

  const submit = (fn: (fd: FormData) => void) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    fn(new FormData(e.currentTarget));
  };
  const err = (field: string) =>
    fields[field] ? t(`orders.fieldError.${fields[field]}`) : undefined;

  const trackingFields = (
    <div className="grid gap-3">
      <Input
        label={t('orders.tracking.number')}
        name="trackingNumber"
        defaultValue={p.tracking.number}
        error={err('trackingNumber')}
        maxLength={80}
        required
      />
      <Input
        label={t('orders.tracking.carrier')}
        name="carrier"
        defaultValue={p.tracking.carrier}
        error={err('carrier')}
        maxLength={80}
      />
      <Input
        label={t('orders.tracking.url')}
        name="trackingUrl"
        type="url"
        defaultValue={p.tracking.url}
        error={err('trackingUrl')}
        hint={t('orders.tracking.urlHint')}
        maxLength={320}
      />
    </div>
  );

  const direct = p.transitions.filter((to) => to !== 'SHIPPED');
  const canShip = p.transitions.includes('SHIPPED');

  return (
    <div className="flex flex-col gap-4">
      <p
        role="status"
        aria-live="polite"
        className={
          message
            ? `rounded-md px-3 py-2 text-body-sm ${message.tone === 'ok' ? 'bg-accent-pine-soft text-accent-pine' : 'bg-accent-clay-soft text-accent-clay-text'}`
            : 'sr-only'
        }
      >
        {message?.text}
      </p>

      {p.refundTodo ? (
        <p className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text">
          {t('orders.refundTodo')}
        </p>
      ) : null}

      <section className={section} aria-label={t('orders.actions.title')}>
        <h2 className="text-h5">{t('orders.actions.title')}</h2>
        {p.transitions.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('orders.actions.none')}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {canShip ? (
              <Button
                variant={shipping ? 'primary' : 'secondary'}
                aria-expanded={shipping}
                onClick={() => setShipping((v) => !v)}
              >
                {t('orders.action.SHIPPED')}
              </Button>
            ) : null}
            {direct.map((to) => (
              <Button
                key={to}
                variant={to === 'CANCELLED' ? 'ghost' : 'secondary'}
                disabled={pending}
                onClick={() => move(to, new FormData())}
              >
                {t(`orders.action.${to}`)}
              </Button>
            ))}
          </div>
        )}
        {canShip && shipping ? (
          <form
            onSubmit={submit((fd) => move('SHIPPED', fd))}
            aria-label={t('orders.tracking.title')}
            className="flex flex-col gap-3 border-t border-border-subtle pt-3"
          >
            {trackingFields}
            <p className="text-caption text-text-muted">{t('orders.tracking.mailHint')}</p>
            <div>
              <Button type="submit" loading={pending}>
                {t('orders.tracking.shipAndMail')}
              </Button>
            </div>
          </form>
        ) : null}
      </section>

      {p.status === 'SHIPPED' ? (
        <section className={section}>
          <h2 className="text-h5">{t('orders.tracking.title')}</h2>
          <form
            onSubmit={submit((fd) =>
              run(() => updateTrackingAction(p.id, fd), t('orders.tracking.updated')),
            )}
            className="flex flex-col gap-3"
          >
            {trackingFields}
            <div>
              <Button type="submit" variant="secondary" loading={pending}>
                {t('orders.tracking.update')}
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {p.refundable > 0 ? (
        <section className={section}>
          <h2 className="text-h5">{t('orders.refund.title')}</h2>
          <p className="text-body-sm text-text-muted">
            {t('orders.refund.hint', { amount: p.refundableInput })}
          </p>
          <form
            onSubmit={submit((fd) => {
              if (!window.confirm(t('orders.refund.confirm', { amount: String(fd.get('amount')) })))
                return;
              run(() => refundAction(p.id, fd), t('orders.refund.done'));
            })}
            className="flex flex-wrap items-end gap-3"
          >
            <Input
              label={t('orders.refund.amount')}
              name="amount"
              inputMode="decimal"
              defaultValue={p.refundableInput}
              error={err('amount')}
              className="w-44"
              required
            />
            <Button type="submit" variant="secondary" loading={pending}>
              {t('orders.refund.submit')}
            </Button>
          </form>
        </section>
      ) : null}

      {p.resend.length > 0 ? (
        <section className={section}>
          <h2 className="text-h5">{t('orders.resend.title')}</h2>
          <div className="flex flex-wrap gap-2">
            {p.resend.map((kind) => (
              <Button
                key={kind}
                variant="secondary"
                size="sm"
                disabled={pending}
                onClick={() => run(() => resendEmailAction(p.id, kind), t('orders.resend.done'))}
              >
                {t(`orders.resend.${kind}`)}
              </Button>
            ))}
          </div>
        </section>
      ) : null}

      <section className={section}>
        <h2 className="text-h5">{t('orders.note.title')}</h2>
        <form
          onSubmit={submit((fd) => run(() => saveNoteAction(p.id, fd), t('orders.note.saved')))}
          className="flex flex-col gap-3"
        >
          <label className="flex flex-col gap-1.5 text-body-sm font-medium">
            {t('orders.note.label')}
            <textarea
              name="note"
              defaultValue={p.note}
              rows={4}
              maxLength={2000}
              className="rounded-md border border-border-control bg-surface px-3 py-2 text-body-sm"
            />
          </label>
          <div>
            <Button type="submit" variant="secondary" loading={pending}>
              {t('orders.note.save')}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
