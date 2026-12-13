'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useAdminT } from '@/admin/i18n-client';
import { Badge } from '@/components/ui';
import { deleteAttributeAction, moveAttributeAction } from '@/server/admin/taxonomy-actions';

export type AttributeTableRow = {
  id: string;
  key: string;
  type: 'TEXT' | 'NUMBER' | 'SELECT' | 'COLOR';
  unit: string | null;
  filterable: boolean;
  productField: string | null;
  name: string;
  optionCount: number;
  productCount: number;
  categoryCount: number;
};

const iconBtn =
  'inline-flex size-8 items-center justify-center rounded-md hover:bg-surface-sand disabled:cursor-not-allowed disabled:text-border-control';

export function AttributeTable({ rows }: { rows: AttributeTableRow[] }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const move = (id: string, dir: -1 | 1) =>
    start(async () => {
      await moveAttributeAction(id, dir);
      router.refresh();
    });
  const remove = (row: AttributeTableRow) => {
    if (!window.confirm(t('attributes.confirmDelete', { name: row.name }))) return;
    setMessage(null);
    start(async () => {
      const r = await deleteAttributeAction(row.id);
      if (r.ok) {
        setMessage({ tone: 'ok', text: t('attributes.deleted') });
        router.refresh();
      } else setMessage({ tone: 'error', text: t(`attributes.error.${r.code}`) });
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <p
        role="status"
        className={
          message?.tone === 'error' ? 'text-body-sm text-error' : 'text-body-sm text-success'
        }
      >
        {message?.text ?? ''}
      </p>
      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[48rem] text-left text-body-sm">
          <thead className="border-b border-border-subtle bg-surface-sand text-text-muted">
            <tr>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.name')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.type')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.options')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.products')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.categories')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.filterable')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.order')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('attributes.col.actions')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr
                key={r.id}
                data-testid={`attr-${r.key}`}
                className="border-b border-border-subtle last:border-b-0"
              >
                <td className="p-3">
                  <Link
                    href={`/admin/attributes/${r.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {r.name}
                  </Link>
                  <p className="text-caption text-text-muted">
                    {r.key}
                    {r.unit ? ` · ${r.unit}` : ''}
                  </p>
                </td>
                <td className="p-3">
                  {t(`attributes.type.${r.type}`)}
                  {r.productField ? (
                    <Badge variant="info" className="ml-2">
                      {t('attributes.fixed')}
                    </Badge>
                  ) : null}
                </td>
                <td className="p-3 tabular-nums">{r.optionCount || '–'}</td>
                <td className="p-3 tabular-nums">{r.productCount}</td>
                <td className="p-3 tabular-nums">{r.categoryCount}</td>
                <td className="p-3">{r.filterable ? t('attributes.yes') : t('attributes.no')}</td>
                <td className="p-3">
                  <button
                    type="button"
                    className={iconBtn}
                    aria-label={`${t('attributes.moveUp')}: ${r.name}`}
                    disabled={pending || i === 0}
                    onClick={() => move(r.id, -1)}
                  >
                    <ArrowUp aria-hidden strokeWidth={1.5} className="size-4" />
                  </button>
                  <button
                    type="button"
                    className={iconBtn}
                    aria-label={`${t('attributes.moveDown')}: ${r.name}`}
                    disabled={pending || i === rows.length - 1}
                    onClick={() => move(r.id, 1)}
                  >
                    <ArrowDown aria-hidden strokeWidth={1.5} className="size-4" />
                  </button>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <Link
                    href={`/admin/attributes/${r.id}`}
                    className="mr-3 underline-offset-2 hover:underline"
                  >
                    {t('attributes.edit')}
                  </Link>
                  <button
                    type="button"
                    className="text-error underline-offset-2 hover:underline disabled:opacity-40"
                    disabled={pending || Boolean(r.productField)}
                    onClick={() => remove(r)}
                    aria-label={`${t('attributes.delete')}: ${r.name}`}
                  >
                    {t('attributes.delete')}
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-text-muted">
                  {t('attributes.empty')}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
