import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { LoyaltySettingsForm } from '@/components/admin/loyalty/settings-form';
import { loyaltyFormFrom } from '@/domain/loyalty-form';
import { formatMoney } from '@/domain/money';
import { loadOverview } from '@/server/admin/loyalty';
import { requireAdmin } from '@/server/admin-guard';

export default async function LoyaltyPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const me = await requireAdmin({ area: 'loyalty' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { q = '' } = await searchParams;
  const o = await loadOverview(q.slice(0, 100));
  const num = new Intl.NumberFormat(me.locale);
  const money = (bani: number) => formatMoney(bani, 'ro');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-h3">{t('loyalty.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('loyalty.intro')}</p>
      <dl className="grid gap-3 sm:grid-cols-3" data-testid="loyalty-liability">
        {[
          ['available', num.format(o.liability.availablePoints), 'loyalty.liability.available'],
          ['pending', num.format(o.liability.pendingPoints), 'loyalty.liability.pending'],
          ['value', money(o.liability.valueBani), 'loyalty.liability.value'],
        ].map(([k, v, label]) => (
          <div key={k} className="rounded-lg border border-border-subtle bg-surface p-4">
            <dt className="text-body-sm text-text-muted">{t(label!)}</dt>
            <dd className="text-h4 tabular-nums" data-testid={`liability-${k}`}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <LoyaltySettingsForm values={loyaltyFormFrom(o.config)} />
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-h5">{t('loyalty.accounts')}</h2>
          <form action="/admin/loyalty" className="flex items-center gap-2" role="search">
            <input
              name="q"
              defaultValue={q}
              aria-label={t('loyalty.search')}
              placeholder={t('loyalty.search')}
              className="h-10 rounded-md border border-border-control bg-surface px-3 text-body-sm"
            />
          </form>
        </div>
        {o.accounts.length === 0 ? (
          <p className="rounded-lg border border-border-subtle bg-surface p-6 text-body-sm text-text-muted">
            {t('loyalty.empty')}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
            <table
              className="w-full min-w-[40rem] text-left text-body-sm"
              data-testid="loyalty-accounts"
            >
              <thead className="border-b border-border-subtle text-text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('loyalty.customer')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('loyalty.available')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('loyalty.pending')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('loyalty.lifetime')}</th>
                </tr>
              </thead>
              <tbody>
                {o.accounts.map((a) => (
                  <tr key={a.customerId} className="border-b border-border-subtle last:border-0">
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/loyalty/${a.customerId}`}
                        className="font-medium underline-offset-2 hover:underline"
                      >
                        {a.name || a.email}
                      </Link>
                      {a.name ? <p className="text-caption text-text-muted">{a.email}</p> : null}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{num.format(a.available)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{num.format(a.pending)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{num.format(a.lifetime)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {o.total > o.accounts.length ? (
          <p className="text-caption text-text-muted">
            {t('loyalty.truncated', { shown: o.accounts.length, total: o.total })}
          </p>
        ) : null}
      </section>
    </div>
  );
}
