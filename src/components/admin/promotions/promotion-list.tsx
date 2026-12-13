'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Badge, Button } from '@/components/ui';
import { formatBaniInput } from '@/domain/product-form';
import { deletePromotionAction } from '@/server/admin/promotions-actions';

type Row = {
  id: string;
  name: string;
  type: 'PERCENT' | 'FIXED_PRICE';
  value: number;
  startsAt: string;
  endsAt: string | null;
  status: 'scheduled' | 'active' | 'ended' | 'disabled';
  targets: number;
};

const TONE = {
  active: 'info',
  scheduled: 'new',
  ended: 'low-stock',
  disabled: 'low-stock',
} as const;

export function PromotionList({ rows, locale }: { rows: Row[]; locale: string }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const fmt = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  if (rows.length === 0)
    return (
      <p className="rounded-lg border border-border-subtle bg-surface p-6 text-body-sm text-text-muted">
        {t('promotions.empty')}
      </p>
    );
  return (
    <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
      <table className="w-full min-w-[40rem] text-left text-body-sm">
        <thead className="border-b border-border-subtle text-text-muted">
          <tr>
            <th className="px-4 py-3 font-medium">{t('promotions.name')}</th>
            <th className="px-4 py-3 font-medium">{t('promotions.discount')}</th>
            <th className="px-4 py-3 font-medium">{t('promotions.window')}</th>
            <th className="px-4 py-3 font-medium">{t('promotions.statusLabel')}</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-border-subtle last:border-0">
              <td className="px-4 py-3">
                <Link
                  href={`/admin/promotions/${r.id}`}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {r.name}
                </Link>
                <div className="text-caption text-text-muted">
                  {t('promotions.targets', { count: r.targets })}
                </div>
              </td>
              <td className="px-4 py-3">
                {r.type === 'PERCENT' ? `−${r.value / 100}%` : `${formatBaniInput(r.value)} lei`}
              </td>
              <td className="px-4 py-3">
                {fmt.format(new Date(r.startsAt))}
                <br />
                {r.endsAt ? `→ ${fmt.format(new Date(r.endsAt))}` : t('promotions.noEnd')}
              </td>
              <td className="px-4 py-3">
                <Badge variant={TONE[r.status]}>{t(`promotions.status.${r.status}`)}</Badge>
              </td>
              <td className="px-4 py-3 text-right">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={pending}
                  aria-label={`${t('promotions.delete')} ${r.name}`}
                  onClick={() => {
                    if (!window.confirm(t('promotions.confirmDelete', { name: r.name }))) return;
                    start(async () => {
                      await deletePromotionAction(r.id);
                      router.refresh();
                    });
                  }}
                >
                  {t('promotions.delete')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
