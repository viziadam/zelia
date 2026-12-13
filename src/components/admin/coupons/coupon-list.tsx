'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Badge, Button } from '@/components/ui';
import { formatBaniInput } from '@/domain/product-form';
import { deleteCouponAction } from '@/server/admin/coupons-actions';

type Row = {
  id: string;
  code: string;
  description: string;
  type: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  value: number;
  minCartBani: number;
  startsAt: string | null;
  endsAt: string | null;
  maxRedemptions: number | null;
  used: number;
  status: 'scheduled' | 'active' | 'ended' | 'exhausted' | 'disabled';
};

const TONE = {
  active: 'info',
  scheduled: 'new',
  ended: 'low-stock',
  exhausted: 'low-stock',
  disabled: 'low-stock',
} as const;

export function CouponList({ rows, locale }: { rows: Row[]; locale: string }) {
  const t = useAdminT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<string | null>(null);
  const fmt = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const discount = (r: Row) =>
    r.type === 'PERCENT'
      ? `−${r.value / 100}%`
      : r.type === 'FIXED'
        ? `−${formatBaniInput(r.value)} lei`
        : t('coupons.typeFreeShipping');
  if (rows.length === 0)
    return (
      <p className="rounded-lg border border-border-subtle bg-surface p-6 text-body-sm text-text-muted">
        {t('coupons.empty')}
      </p>
    );
  return (
    <div className="flex flex-col gap-3">
      {notice ? (
        <p role="status" className="text-body-sm text-error">
          {notice}
        </p>
      ) : null}
      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[44rem] text-left text-body-sm">
          <thead className="border-b border-border-subtle text-text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">{t('coupons.code')}</th>
              <th className="px-4 py-3 font-medium">{t('coupons.discount')}</th>
              <th className="px-4 py-3 font-medium">{t('coupons.window')}</th>
              <th className="px-4 py-3 font-medium">{t('coupons.usage')}</th>
              <th className="px-4 py-3 font-medium">{t('coupons.statusLabel')}</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-border-subtle last:border-0">
                <td className="px-4 py-3">
                  <Link
                    href={`/admin/coupons/${r.id}`}
                    className="font-medium tracking-wide underline-offset-2 hover:underline"
                  >
                    {r.code}
                  </Link>
                  <div className="text-caption text-text-muted">{r.description}</div>
                </td>
                <td className="px-4 py-3">
                  {discount(r)}
                  {r.minCartBani > 0 ? (
                    <div className="text-caption text-text-muted">
                      {t('coupons.minCartShort', { amount: formatBaniInput(r.minCartBani) })}
                    </div>
                  ) : null}
                </td>
                <td className="px-4 py-3">
                  {r.startsAt || r.endsAt ? (
                    <>
                      {r.startsAt ? fmt.format(new Date(r.startsAt)) : '…'}
                      <br />→ {r.endsAt ? fmt.format(new Date(r.endsAt)) : t('coupons.noEnd')}
                    </>
                  ) : (
                    t('coupons.always')
                  )}
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {r.maxRedemptions != null ? `${r.used} / ${r.maxRedemptions}` : r.used}
                </td>
                <td className="px-4 py-3">
                  <Badge variant={TONE[r.status]}>{t(`coupons.status.${r.status}`)}</Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={pending}
                    aria-label={`${t('coupons.delete')} ${r.code}`}
                    onClick={() => {
                      if (!window.confirm(t('coupons.confirmDelete', { code: r.code }))) return;
                      start(async () => {
                        const res = await deleteCouponAction(r.id);
                        setNotice(res.ok ? null : t('coupons.deleteBlocked', { code: r.code }));
                        router.refresh();
                      });
                    }}
                  >
                    {t('coupons.delete')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
