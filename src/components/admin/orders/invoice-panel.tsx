'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui';
import type { InvoiceState } from '@/domain/invoicing';
import {
  cancelInvoiceAction,
  issueInvoiceAction,
  resendInvoiceEmailAction,
  type InvoiceActionResult,
} from '@/server/admin/invoicing-actions';

export type InvoicePanelProps = {
  id: string;
  state: InvoiceState;
  /** The order can be invoiced now (otherwise `reason` says why not). */
  canIssue: boolean;
  reason: 'already_invoiced' | 'not_payable' | 'cancelled' | null;
  invoiceNumber: string | null;
  cancelNumber: string | null;
  /** Preformatted dates. */
  issuedAt: string | null;
  cancelledAt: string | null;
  /** The adapter makes real documents (not the manual marker). */
  provider: boolean;
};

const section = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export function InvoicePanel(p: InvoicePanelProps) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  /** The state line already tells the outcome of issuing/cancelling; only the e-mail needs a message. */
  const run = (fn: () => Promise<InvoiceActionResult>, okKey: string | null) => {
    setMessage(null);
    start(async () => {
      const r = await fn();
      setMessage(
        r.ok
          ? okKey
            ? { tone: 'ok', text: t(okKey) }
            : null
          : { tone: 'error', text: errorText(t, r.code) },
      );
      router.refresh();
    });
  };
  const confirmCancel = () => {
    if (window.confirm(t('orders.invoice.confirmCancel'))) {
      run(() => cancelInvoiceAction(p.id), null);
    }
  };

  return (
    <section className={section} aria-label={t('orders.invoice.title')} data-testid="invoice-panel">
      <h2 className="text-h5">{t('orders.invoice.title')}</h2>
      <p className="text-body-sm" data-testid="invoice-state">
        {t(`orders.invoice.state.${p.state}`)}
      </p>
      {p.invoiceNumber ? (
        <p className="text-body-sm" data-testid="invoice-number">
          {t('orders.invoice.number', { number: p.invoiceNumber })}
          {p.issuedAt ? ` · ${p.issuedAt}` : ''}
        </p>
      ) : null}
      {p.state === 'cancelled' ? (
        <p className="text-body-sm" data-testid="invoice-cancel-number">
          {t('orders.invoice.cancelNumber', { number: p.cancelNumber ?? '–' })}
          {p.cancelledAt ? ` · ${p.cancelledAt}` : ''}
        </p>
      ) : null}
      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={message.tone === 'error' ? 'text-body-sm text-danger' : 'text-body-sm'}
          data-testid="invoice-message"
        >
          {message.text}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {p.state === 'none' && p.canIssue ? (
          <Button
            type="button"
            loading={pending}
            onClick={() => run(() => issueInvoiceAction(p.id), null)}
          >
            {t('orders.invoice.issue')}
          </Button>
        ) : null}
        {p.state === 'issued' ? (
          <>
            <a
              href={`/api/admin/orders/${p.id}/invoice`}
              className="inline-flex h-10 items-center rounded-md border border-border-control px-4 text-body-sm font-medium"
            >
              {t('orders.invoice.pdf')}
            </a>
            <Button
              type="button"
              variant="secondary"
              loading={pending}
              onClick={() =>
                run(() => resendInvoiceEmailAction(p.id), 'orders.invoice.done.emailed')
              }
            >
              {t('orders.invoice.resend')}
            </Button>
          </>
        ) : null}
        {p.state === 'issued' || p.state === 'manual' ? (
          <Button type="button" variant="secondary" loading={pending} onClick={confirmCancel}>
            {t('orders.invoice.cancel')}
          </Button>
        ) : null}
      </div>
      {p.state === 'none' && !p.canIssue && p.reason ? (
        <p className="text-caption text-text-muted">{t(`orders.invoice.reason.${p.reason}`)}</p>
      ) : null}
      {p.state === 'manual' || (p.state === 'none' && !p.provider) ? (
        <p className="text-caption text-text-muted">{t('orders.invoice.manualHint')}</p>
      ) : null}
    </section>
  );
}

function errorText(t: (k: string, p?: Record<string, string | number>) => string, code: string) {
  const known = [
    'not_found',
    'already_invoiced',
    'cancelled',
    'not_payable',
    'in_progress',
    'no_items',
    'totals_mismatch',
    'not_invoiced',
    'already_cancelled',
    'no_pdf',
    'email_failed',
    'email_skipped',
    'auth_failed',
    'not_configured',
    'no_block',
    'timeout',
    'network',
  ];
  return known.includes(code)
    ? t(`orders.invoice.error.${code}`)
    : t('orders.invoice.error.provider', { code });
}
