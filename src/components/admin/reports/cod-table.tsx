'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { ReportTable } from '@/components/admin/reports/report-table';
import { Button } from '@/components/ui';
import { setCodSettlementAction } from '@/server/admin/cod-actions';

export type CodTableRow = {
  id: string;
  number: number;
  deliveredOn: string;
  name: string;
  tracking: string;
  amount: string;
  received: boolean;
  receivedOn: string;
};

/** Delivered COD orders with check boxes; the selection (or one row) is marked received / with the supplier. */
export function CodTable({ rows, footer }: { rows: CodTableRow[]; footer: string[] }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState('');

  const apply = (ids: string[], to: 'RECEIVED' | 'WITH_SUPPLIER') => {
    if (ids.length === 0) return;
    const fd = new FormData();
    fd.set('to', to);
    for (const id of ids) fd.append('id', id);
    start(async () => {
      const { changed } = await setCodSettlementAction(fd);
      setSelected(new Set());
      setNotice(t('reports.cod.changed', { count: changed }));
      router.refresh();
    });
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const chosen = [...selected];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={pending || chosen.length === 0}
          onClick={() => apply(chosen, 'RECEIVED')}
        >
          {t('reports.cod.markReceived')}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={pending || chosen.length === 0}
          onClick={() => apply(chosen, 'WITH_SUPPLIER')}
        >
          {t('reports.cod.markWithSupplier')}
        </Button>
        <span className="text-body-sm text-text-muted">
          {t('reports.cod.selected', { count: chosen.length })}
        </span>
        <span role="status" className="text-body-sm text-text-muted">
          {notice}
        </span>
      </div>
      <ReportTable
        testId="cod-table"
        columns={[
          { label: t('reports.cod.col.select') },
          { label: t('reports.cod.col.order') },
          { label: t('reports.cod.col.delivered') },
          { label: t('reports.cod.col.customer') },
          { label: t('reports.cod.col.tracking') },
          { label: t('reports.cod.col.amount'), align: 'right' },
          { label: t('reports.cod.col.status') },
          { label: t('reports.cod.col.action') },
        ]}
        rows={rows.map((r) => [
          <input
            key="s"
            type="checkbox"
            className="size-5"
            checked={selected.has(r.id)}
            onChange={() => toggle(r.id)}
            aria-label={t('reports.cod.selectOrder', { number: r.number })}
          />,
          `#${r.number}`,
          r.deliveredOn,
          r.name,
          r.tracking,
          r.amount,
          r.received
            ? t('reports.cod.statusReceived', { date: r.receivedOn })
            : t('reports.cod.statusWithSupplier'),
          <Button
            key="a"
            type="button"
            variant="secondary"
            size="sm"
            disabled={pending}
            onClick={() => apply([r.id], r.received ? 'WITH_SUPPLIER' : 'RECEIVED')}
            aria-label={`${
              r.received ? t('reports.cod.markWithSupplier') : t('reports.cod.markReceived')
            } #${r.number}`}
          >
            {r.received ? t('reports.cod.undo') : t('reports.cod.receivedShort')}
          </Button>,
        ])}
        footer={['', '', '', '', ...footer]}
      />
      <label className="flex items-center gap-2 text-body-sm">
        <input
          type="checkbox"
          className="size-5"
          checked={allSelected}
          onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
        />
        {t('reports.cod.selectAll')}
      </label>
    </div>
  );
}
