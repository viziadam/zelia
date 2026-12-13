'use client';

import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Badge, Button, Select } from '@/components/ui';
import { HOME_BLOCK_TYPES, type HomeBlockType } from '@/domain/home-blocks';
import {
  createBlockAction,
  deleteBlockAction,
  moveBlockAction,
  setBlockEnabledAction,
} from '@/server/admin/homepage-actions';

type Row = {
  id: string;
  type: HomeBlockType;
  summary: string;
  startsAt: string | null;
  endsAt: string | null;
  status: 'active' | 'scheduled' | 'ended' | 'disabled';
  banners: number;
};

const TONE = {
  active: 'info',
  scheduled: 'new',
  ended: 'low-stock',
  disabled: 'low-stock',
} as const;

export function BlockList({ rows, locale }: { rows: Row[]; locale: string }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [newType, setNewType] = useState<HomeBlockType>('usp');
  const fmt = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const act = (fn: () => Promise<unknown>) =>
    start(async () => {
      await fn();
      router.refresh();
    });
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-2" aria-label={t('homepage.blocks')}>
        {rows.map((r, i) => (
          <li
            key={r.id}
            data-testid="block-row"
            data-block-type={r.type}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-border-subtle bg-surface p-3"
          >
            <div className="flex flex-col">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending || i === 0}
                aria-label={`${t('homepage.moveUp')}: ${t(`homepage.type.${r.type}`)}`}
                onClick={() => act(() => moveBlockAction(r.id, 'up'))}
              >
                <ArrowUp aria-hidden className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending || i === rows.length - 1}
                aria-label={`${t('homepage.moveDown')}: ${t(`homepage.type.${r.type}`)}`}
                onClick={() => act(() => moveBlockAction(r.id, 'down'))}
              >
                <ArrowDown aria-hidden className="size-4" />
              </Button>
            </div>
            <div className="min-w-0 flex-1">
              <Link
                href={`/admin/homepage/${r.id}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {t(`homepage.type.${r.type}`)}
              </Link>
              <p className="truncate text-caption text-text-muted">
                {[
                  r.summary,
                  r.type === 'hero' ? t('homepage.bannerCount', { count: r.banners }) : '',
                  r.startsAt ? `${t('homepage.from')} ${fmt.format(new Date(r.startsAt))}` : '',
                  r.endsAt ? `${t('homepage.until')} ${fmt.format(new Date(r.endsAt))}` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <Badge variant={TONE[r.status]}>{t(`homepage.status.${r.status}`)}</Badge>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={pending}
              onClick={() => act(() => setBlockEnabledAction(r.id, r.status === 'disabled'))}
            >
              {r.status === 'disabled' ? t('homepage.enable') : t('homepage.disable')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              aria-label={`${t('homepage.delete')}: ${t(`homepage.type.${r.type}`)}`}
              onClick={() => {
                if (
                  !window.confirm(
                    t('homepage.confirmDelete', { name: t(`homepage.type.${r.type}`) }),
                  )
                )
                  return;
                act(() => deleteBlockAction(r.id));
              }}
            >
              <Trash2 aria-hidden className="size-4" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-dashed border-border-control p-3">
        <Select
          label={t('homepage.newBlock')}
          value={newType}
          onChange={(e) => setNewType(e.target.value as HomeBlockType)}
          className="min-w-56"
        >
          {HOME_BLOCK_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`homepage.type.${x}`)}
            </option>
          ))}
        </Select>
        <Button
          type="button"
          disabled={pending}
          onClick={() => act(() => createBlockAction(newType))}
        >
          {t('homepage.addBlock')}
        </Button>
      </div>
    </div>
  );
}
