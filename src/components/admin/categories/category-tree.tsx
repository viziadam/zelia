'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { ArrowDown, ArrowLeftToLine, ArrowRightToLine, ArrowUp, GripVertical } from 'lucide-react';
import { useAdminT } from '@/admin/i18n-client';
import { Badge } from '@/components/ui';
import { deleteCategoryAction, moveCategoryAction } from '@/server/admin/taxonomy-actions';

export type TreeRow = {
  id: string;
  key: string;
  parentId: string | null;
  position: number;
  enabled: boolean;
  showInMenu: boolean;
  name: string;
  locales: string[];
  productCount: number;
};

type Drop = { id: string; where: 'before' | 'after' | 'inside' };

const iconBtn =
  'inline-flex size-8 items-center justify-center rounded-md text-text hover:bg-surface-sand disabled:cursor-not-allowed disabled:text-border-control';

export function CategoryTree({ rows }: { rows: TreeRow[] }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop | null>(null);

  const childrenOf = useMemo(() => {
    const m = new Map<string | null, TreeRow[]>();
    for (const r of rows) m.set(r.parentId, [...(m.get(r.parentId) ?? []), r]);
    for (const list of m.values()) list.sort((a, b) => a.position - b.position);
    return m;
  }, [rows]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  const flat = useMemo(() => {
    const out: { row: TreeRow; depth: number }[] = [];
    const walk = (parent: string | null, depth: number) => {
      for (const r of childrenOf.get(parent) ?? []) {
        out.push({ row: r, depth });
        walk(r.id, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  }, [childrenOf]);

  const errorText = (code: string, locale?: string) =>
    t(
      `categories.error.${['cycle', 'too_deep', 'slug_taken', 'not_found'].includes(code) ? code : 'generic'}`,
      { locale: locale ? t(`categories.lang.${locale}`) : '' },
    );

  function move(id: string, parentId: string | null, index: number) {
    setMessage(null);
    start(async () => {
      const r = await moveCategoryAction(id, parentId, index);
      if (r.ok) {
        setMessage({ tone: 'ok', text: t('categories.moved') });
        router.refresh();
      } else setMessage({ tone: 'error', text: errorText(r.code, r.locale) });
    });
  }

  const siblings = (row: TreeRow) => childrenOf.get(row.parentId) ?? [];

  function indent(row: TreeRow) {
    const sibs = siblings(row);
    const prev = sibs[sibs.indexOf(row) - 1];
    if (prev) move(row.id, prev.id, (childrenOf.get(prev.id) ?? []).length);
  }
  function outdent(row: TreeRow) {
    const parent = row.parentId ? byId.get(row.parentId) : undefined;
    if (!parent) return;
    const aunts = childrenOf.get(parent.parentId) ?? [];
    move(row.id, parent.parentId, aunts.indexOf(parent) + 1);
  }

  function onDrop(target: TreeRow, where: Drop['where']) {
    const id = dragId;
    setDragId(null);
    setDrop(null);
    if (!id || id === target.id) return;
    if (where === 'inside') {
      move(id, target.id, (childrenOf.get(target.id) ?? []).length);
      return;
    }
    const sibs = (childrenOf.get(target.parentId) ?? []).filter((s) => s.id !== id);
    const at = sibs.findIndex((s) => s.id === target.id);
    move(id, target.parentId, where === 'before' ? at : at + 1);
  }

  const dropZone = (e: React.DragEvent<HTMLElement>): Drop['where'] => {
    const box = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - box.top) / box.height;
    return y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'inside';
  };

  function remove(row: TreeRow) {
    if (!window.confirm(t('categories.confirmDelete', { name: row.name }))) return;
    setMessage(null);
    start(async () => {
      const r = await deleteCategoryAction(row.id);
      if (r.ok) {
        setMessage({ tone: 'ok', text: t('categories.deleted') });
        router.refresh();
      } else setMessage({ tone: 'error', text: t(`categories.error.${r.code}`) });
    });
  }

  if (flat.length === 0) return <p className="text-text-muted">{t('categories.empty')}</p>;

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
      <ul
        aria-label={t('categories.treeLabel')}
        className="overflow-hidden rounded-lg border border-border-subtle bg-surface"
      >
        {flat.map(({ row, depth }) => {
          const sibs = siblings(row);
          const i = sibs.indexOf(row);
          const isDrop = drop?.id === row.id && dragId !== row.id;
          return (
            <li
              key={row.id}
              data-testid={`cat-${row.key}`}
              draggable={!pending}
              onDragStart={(e) => {
                setDragId(row.id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', row.id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setDrop(null);
              }}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                const where = dropZone(e);
                setDrop((cur) =>
                  cur?.id === row.id && cur.where === where ? cur : { id: row.id, where },
                );
              }}
              onDrop={(e) => {
                e.preventDefault();
                onDrop(row, dropZone(e));
              }}
              className={
                'flex items-center gap-2 border-b border-border-subtle py-1.5 pr-2 last:border-b-0 ' +
                (dragId === row.id ? 'opacity-40 ' : '') +
                (isDrop && drop?.where === 'inside' ? 'bg-accent-pine-soft ' : '') +
                (isDrop && drop?.where === 'before' ? 'border-t-2 border-t-primary ' : '') +
                (isDrop && drop?.where === 'after' ? 'border-b-2 border-b-primary ' : '')
              }
              style={{ paddingLeft: `${8 + depth * 28}px` }}
            >
              <GripVertical
                aria-hidden
                strokeWidth={1.5}
                className="size-4 shrink-0 cursor-grab text-text-muted"
              />
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                <Link
                  href={`/admin/categories/${row.id}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {row.name}
                </Link>
                <span className="text-caption text-text-muted">{row.key}</span>
                <span className="text-caption text-text-muted">
                  {t('categories.products', { count: row.productCount })}
                </span>
                {!row.enabled ? <Badge variant="low-stock">{t('categories.hidden')}</Badge> : null}
                {row.enabled && !row.showInMenu ? (
                  <Badge variant="info">{t('categories.notInMenu')}</Badge>
                ) : null}
                {row.locales.length < 3 ? (
                  <Badge variant="info">{t('categories.onlyRo')}</Badge>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center">
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={`${t('categories.moveUp')}: ${row.name}`}
                  disabled={pending || i === 0}
                  onClick={() => move(row.id, row.parentId, i - 1)}
                >
                  <ArrowUp aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={`${t('categories.moveDown')}: ${row.name}`}
                  disabled={pending || i === sibs.length - 1}
                  onClick={() => move(row.id, row.parentId, i + 1)}
                >
                  <ArrowDown aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={`${t('categories.indent')}: ${row.name}`}
                  disabled={pending || i === 0}
                  onClick={() => indent(row)}
                >
                  <ArrowRightToLine aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
                <button
                  type="button"
                  className={iconBtn}
                  aria-label={`${t('categories.outdent')}: ${row.name}`}
                  disabled={pending || !row.parentId}
                  onClick={() => outdent(row)}
                >
                  <ArrowLeftToLine aria-hidden strokeWidth={1.5} className="size-4" />
                </button>
                <Link
                  href={`/admin/categories/new?parent=${row.id}`}
                  className="ml-1 rounded-md px-2 py-1 text-caption hover:bg-surface-sand"
                >
                  {t('categories.newChild')}
                </Link>
                <button
                  type="button"
                  className="rounded-md px-2 py-1 text-caption text-error hover:bg-surface-sand disabled:opacity-40"
                  disabled={pending}
                  onClick={() => remove(row)}
                  aria-label={`${t('categories.delete')}: ${row.name}`}
                >
                  {t('categories.delete')}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
