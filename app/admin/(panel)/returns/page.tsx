import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ReturnStatusBadge } from '@/components/admin/returns/status-badge';
import { Button, buttonClasses } from '@/components/ui';
import { formatMoney } from '@/domain/money';
import { RETURN_STATUSES, isReturnStatus } from '@/domain/rma';
import { listReturns, RETURN_PAGE_SIZE } from '@/server/admin/returns';
import { requireAdmin } from '@/server/admin-guard';

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ReturnsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const me = await requireAdmin({ area: 'orders' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const sp = await searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? '';
  const status = isReturnStatus(one('status')) ? (one('status') as never) : null;
  const q = one('q').trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(one('page'), 10) || 1);
  const list = await listReturns({ status, q, page });

  const date = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'medium',
    timeZone: 'Europe/Bucharest',
  });
  const href = (patch: { status?: string | null; page?: number }) => {
    const p = new URLSearchParams();
    const s = patch.status === undefined ? status : patch.status;
    if (s) p.set('status', s);
    if (q) p.set('q', q);
    if ((patch.page ?? 1) > 1) p.set('page', String(patch.page));
    const qs = p.toString();
    return `/admin/returns${qs ? `?${qs}` : ''}`;
  };
  const pages = Math.max(1, Math.ceil(list.total / RETURN_PAGE_SIZE));
  const controls = 'h-11 rounded-md border border-border-control bg-surface px-3 text-body-sm';

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-h3">{t('returns.title')}</h1>
        <p className="text-body-sm text-text-muted">{t('returns.intro')}</p>
      </header>

      <nav aria-label={t('returns.filter.tabs')} className="flex flex-wrap gap-2">
        {[null, ...RETURN_STATUSES].map((s) => (
          <Link
            key={s ?? 'all'}
            href={href({ status: s })}
            aria-current={status === s ? 'page' : undefined}
            className={
              'inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-body-sm ' +
              (status === s
                ? 'border-primary bg-primary text-surface'
                : 'border-border-control bg-surface hover:bg-surface-sand')
            }
          >
            {s ? t(`returns.status.${s}`) : t('returns.filter.all')}
            {s ? <span className="text-caption">{list.counts[s]}</span> : null}
          </Link>
        ))}
      </nav>

      <form method="get" role="search" className="flex flex-wrap items-end gap-3">
        {status ? <input type="hidden" name="status" value={status} /> : null}
        <label className="flex min-w-52 flex-1 flex-col gap-1.5 text-body-sm font-medium">
          {t('returns.search')}
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t('returns.searchPlaceholder')}
            className={controls}
          />
        </label>
        <Button type="submit">{t('returns.apply')}</Button>
        <Link href="/admin/returns" className={buttonClasses({ variant: 'ghost' })}>
          {t('returns.reset')}
        </Link>
      </form>

      {list.rows.length === 0 ? (
        <p className="rounded-lg border border-border-subtle bg-surface p-6 text-text-muted">
          {t('returns.empty')}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
          <table className="w-full min-w-[44rem] text-left text-body-sm" data-testid="return-table">
            <thead className="bg-surface-sand text-caption text-text-muted uppercase">
              <tr>
                <th scope="col" className="px-4 py-3">
                  {t('returns.col.order')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('returns.col.date')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('returns.col.customer')}
                </th>
                <th scope="col" className="px-4 py-3">
                  {t('returns.col.status')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('returns.col.units')}
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  {t('returns.col.refund')}
                </th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => (
                <tr key={r.id} className="border-t border-border-subtle hover:bg-surface-sand/50">
                  <td className="px-4 py-3 font-medium">
                    <Link
                      href={`/admin/returns/${r.id}`}
                      className="underline underline-offset-2"
                      data-testid={`return-${r.order.number}`}
                    >
                      #{r.order.number}
                    </Link>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{date.format(r.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div>
                      {r.order.shipFirstName} {r.order.shipLastName}
                    </div>
                    <div className="text-caption text-text-muted">{r.order.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <ReturnStatusBadge status={r.status} label={t(`returns.status.${r.status}`)} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {r.items.reduce((s, i) => s + i.quantity, 0)}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {r.refundBani > 0 ? formatMoney(r.refundBani, me.locale) : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 ? (
        <nav aria-label={t('returns.pagination')} className="flex items-center gap-3 text-body-sm">
          {page > 1 ? <Link href={href({ page: page - 1 })}>← {t('returns.prev')}</Link> : null}
          <span>{t('returns.page', { page, pages })}</span>
          {page < pages ? <Link href={href({ page: page + 1 })}>{t('returns.next')} →</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
