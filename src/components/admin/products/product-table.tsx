'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Badge, Button, Input, Select } from '@/components/ui';
import { formatMoney } from '@/domain/money';
import { bulkAction, type BulkState } from '@/server/admin/products-actions';

export type TableRow = {
  id: string;
  sku: string;
  name: string;
  brand: string;
  imageUrl: string | null;
  status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
  priceBani: number;
  compareAtPriceBani: number | null;
  available: number;
  synced: boolean;
  variantGroupCode: string | null;
  categoryName: string | null;
  updatedAt: string;
};

const STATUS_BADGE = { ACTIVE: 'new', DRAFT: 'info', ARCHIVED: 'low-stock' } as const;

export function ProductTable({
  rows,
  categories,
}: {
  rows: TableRow[];
  categories: { id: string; label: string }[];
}) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [action, setAction] = useState('');
  const [state, run, pending] = useActionState<BulkState, FormData>(bulkAction, null);
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggle = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const date = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Europe/Bucharest' }).format(
      new Date(iso),
    );

  return (
    <div className="flex flex-col gap-3">
      <form
        action={run}
        className="flex flex-wrap items-end gap-3 rounded-lg border border-border-subtle bg-surface-sand p-3"
        aria-label={t('products.bulk.panel')}
      >
        {[...selected].map((id) => (
          <input key={id} type="hidden" name="ids" value={id} />
        ))}
        <p className="self-center text-body-sm font-medium" aria-live="polite">
          {t('products.bulk.selected', { count: selected.size })}
        </p>
        <Select
          label={t('products.bulk.action')}
          name="action"
          value={action}
          onChange={(e) => setAction(e.target.value)}
          className="min-w-56"
        >
          <option value="">{t('products.bulk.choose')}</option>
          <option value="status">{t('products.bulk.status')}</option>
          <option value="price_percent">{t('products.bulk.pricePercent')}</option>
          <option value="add_category">{t('products.bulk.addCategory')}</option>
        </Select>
        {action === 'status' ? (
          <Select label={t('products.bulk.newStatus')} name="status" defaultValue="ACTIVE">
            {(['ACTIVE', 'DRAFT', 'ARCHIVED'] as const).map((s) => (
              <option key={s} value={s}>
                {t(`products.status.${s}`)}
              </option>
            ))}
          </Select>
        ) : null}
        {action === 'price_percent' ? (
          <>
            <Input
              label={t('products.bulk.percent')}
              name="percent"
              inputMode="decimal"
              hint={t('products.bulk.percentHint')}
              className="w-56"
              required
            />
            <Select label={t('products.bulk.rounding')} name="rounding" defaultValue="99">
              {(['99', '00', 'none'] as const).map((r) => (
                <option key={r} value={r}>
                  {t(`products.rounding.${r}`)}
                </option>
              ))}
            </Select>
          </>
        ) : null}
        {action === 'add_category' ? (
          <Select label={t('products.bulk.category')} name="categoryId" required>
            <option value="">{t('products.bulk.choose')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        ) : null}
        <Button type="submit" loading={pending} disabled={!action || selected.size === 0}>
          {t('products.bulk.run')}
        </Button>
        <p role="status" className="self-center text-body-sm">
          {state === null
            ? selected.size === 0 && action
              ? t('products.bulk.needSelection')
              : ''
            : state.ok
              ? t('products.bulk.done', { count: state.changed ?? 0 })
              : t('products.bulk.error')}
        </p>
      </form>

      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[56rem] text-left text-body-sm">
          <thead className="border-b border-border-subtle bg-surface-sand text-text-muted">
            <tr>
              <th scope="col" className="w-10 p-3">
                <input
                  type="checkbox"
                  aria-label={t('products.bulk.selectAll')}
                  checked={allSelected}
                  onChange={() =>
                    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))
                  }
                  className="size-4 accent-primary"
                />
              </th>
              <th scope="col" className="w-16 p-3">
                <span className="sr-only">{t('products.col.image')}</span>
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('products.col.name')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('products.col.sku')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('products.col.price')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('products.col.stock')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('products.col.status')}
              </th>
              <th scope="col" className="p-3 font-medium">
                {t('products.col.updated')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.id}
                className="border-b border-border-subtle last:border-b-0 hover:bg-surface-sand/50"
              >
                <td className="p-3">
                  <input
                    type="checkbox"
                    aria-label={`${t('products.col.select')}: ${r.name}`}
                    checked={selected.has(r.id)}
                    onChange={() => toggle(r.id)}
                    className="size-4 accent-primary"
                  />
                </td>
                <td className="p-3">
                  {r.imageUrl ? (
                    <Image
                      src={r.imageUrl}
                      alt=""
                      width={48}
                      height={48}
                      unoptimized
                      className="size-12 rounded-md bg-surface-sand object-cover"
                    />
                  ) : (
                    <span className="flex size-12 items-center justify-center rounded-md bg-surface-sand text-caption text-text-muted">
                      –
                    </span>
                  )}
                </td>
                <td className="p-3">
                  <Link
                    href={`/admin/products/${r.id}`}
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    {r.name}
                  </Link>
                  <p className="text-caption text-text-muted">
                    {r.brand}
                    {r.categoryName ? ` · ${r.categoryName}` : ''}
                    {r.variantGroupCode
                      ? ` · ${t('products.variantGroup', { code: r.variantGroupCode })}`
                      : ''}
                  </p>
                </td>
                <td className="p-3 tabular-nums">{r.sku}</td>
                <td className="p-3 tabular-nums">
                  {formatMoney(r.priceBani, locale)}
                  {r.compareAtPriceBani ? (
                    <s className="ml-2 text-caption text-text-muted">
                      {formatMoney(r.compareAtPriceBani, locale)}
                    </s>
                  ) : null}
                </td>
                <td className="p-3 tabular-nums">
                  {r.available}
                  {!r.synced ? (
                    <p className="text-caption text-text-muted">{t('products.stockNotSynced')}</p>
                  ) : null}
                </td>
                <td className="p-3">
                  <Badge variant={STATUS_BADGE[r.status]}>{t(`products.status.${r.status}`)}</Badge>
                </td>
                <td className="p-3 whitespace-nowrap text-text-muted">{date(r.updatedAt)}</td>
              </tr>
            ))}
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-text-muted">
                  {t('products.empty')}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
