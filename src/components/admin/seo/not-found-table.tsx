'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Button } from '@/components/ui';
import { controlBorder, controlClasses } from '@/components/ui/field';
import { cn } from '@/lib/cn';
import { dismissNotFoundAction, redirectNotFoundAction } from '@/server/admin/seo-actions';

type Row = { id: string; path: string; count: number; lastSeenAt: string; referrer: string | null };

function RowForm({ row }: { row: Row }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [to, setTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <tr className="border-t border-border-subtle align-top" data-testid="nf-row">
      <td className="py-2 pr-3 font-mono text-caption break-all">{row.path}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{row.count}</td>
      <td className="py-2 pr-3 text-caption whitespace-nowrap text-text-muted">
        {new Intl.DateTimeFormat('hu-HU', {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone: 'Europe/Bucharest',
        }).format(new Date(row.lastSeenAt))}
      </td>
      <td className="py-2 pr-3 text-caption break-all text-text-muted">{row.referrer ?? '–'}</td>
      <td className="py-2">
        <div className="flex flex-wrap items-start gap-2">
          <div className="flex flex-col gap-1">
            <input
              aria-label={t('seo.notFound.target')}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="/genti"
              aria-invalid={error ? true : undefined}
              className={cn(controlClasses, controlBorder(error ?? undefined), 'min-w-48')}
            />
            {error ? <span className="text-caption text-error">{error}</span> : null}
          </div>
          <Button
            type="button"
            size="sm"
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await redirectNotFoundAction(row.id, to);
                if (r.ok) {
                  setError(null);
                  router.refresh();
                } else setError(t(`settings.fieldError.${r.errors.to ?? 'invalid'}`));
              })
            }
          >
            {t('seo.notFound.redirect')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() =>
              start(async () => {
                await dismissNotFoundAction(row.id);
                router.refresh();
              })
            }
          >
            {t('seo.notFound.dismiss')}
          </Button>
        </div>
      </td>
    </tr>
  );
}

/** Missing storefront addresses with a one-click 301 (S5.3). */
export function NotFoundTable({ rows }: { rows: Row[] }) {
  const t = useAdminT();
  if (rows.length === 0) {
    return <p className="text-body-sm text-text-muted">{t('seo.notFound.empty')}</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface p-4">
      <table className="w-full text-body-sm">
        <thead>
          <tr className="text-left text-caption text-text-muted">
            <th className="pr-3 pb-2 font-medium">{t('seo.notFound.path')}</th>
            <th className="pr-3 pb-2 text-right font-medium">{t('seo.notFound.count')}</th>
            <th className="pr-3 pb-2 font-medium">{t('seo.notFound.lastSeen')}</th>
            <th className="pr-3 pb-2 font-medium">{t('seo.notFound.referrer')}</th>
            <th className="pb-2 font-medium">{t('seo.notFound.action')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <RowForm key={r.id} row={r} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
