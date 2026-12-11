'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui';
import type { SupplierAdapterId } from '@/domain/supplier';
import { forwardOrderAction } from '@/server/admin/integrations-actions';

export type SupplierPanelProps = {
  id: string;
  adapterId: SupplierAdapterId;
  /** ISO time the order went to the supplier, if it did. */
  forwardedAt: string | null;
  externalId: string | null;
  /** The order can be forwarded now. */
  canForward: boolean;
  attempts: number;
  maxAttempts: number;
  error: string | null;
  /** Download link of the order sheet; null before the order is confirmed. */
  sheetUrl: string | null;
};

const section = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export function SupplierPanel(p: SupplierPanelProps) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const exhausted = p.attempts >= p.maxAttempts;

  const forward = () => {
    setMessage(null);
    start(async () => {
      const r = await forwardOrderAction(p.id, { retry: exhausted });
      if (r.ok) {
        setMessage({ tone: 'ok', text: t(`orders.supplier.done.${r.status}`) });
        router.refresh();
      } else {
        setMessage({ tone: 'error', text: t(`orders.supplier.error.${r.code}`) });
        router.refresh();
      }
    });
  };

  return (
    <section
      className={section}
      aria-label={t('orders.supplier.title')}
      data-testid="supplier-panel"
    >
      <h2 className="text-h5">{t('orders.supplier.title')}</h2>
      {p.forwardedAt ? (
        <p className="text-body-sm" data-testid="supplier-forwarded">
          {t('orders.supplier.forwarded', {
            mode: t(`orders.supplier.mode.${p.adapterId}`),
            ref: p.externalId ?? '–',
          })}
        </p>
      ) : null}
      {!p.forwardedAt && p.error ? (
        <p className="text-body-sm text-danger" role="alert">
          {t('orders.supplier.failed', {
            attempt: p.attempts,
            max: p.maxAttempts,
            error: p.error,
          })}
        </p>
      ) : null}
      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={message.tone === 'error' ? 'text-body-sm text-danger' : 'text-body-sm'}
        >
          {message.text}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {p.canForward ? (
          <Button type="button" loading={pending} onClick={forward}>
            {exhausted ? t('orders.supplier.retry') : t('orders.supplier.forward')}
          </Button>
        ) : null}
        {p.sheetUrl ? (
          <a
            href={p.sheetUrl}
            className="inline-flex h-10 items-center rounded-md border border-border-control px-4 text-body-sm font-medium"
          >
            {t('orders.supplier.sheet')}
          </a>
        ) : null}
      </div>
      {!p.canForward && !p.forwardedAt ? (
        <p className="text-caption text-text-muted">{t('orders.supplier.notReady')}</p>
      ) : null}
    </section>
  );
}
