import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AdjustForm } from '@/components/admin/loyalty/adjust-form';
import { buttonClasses } from '@/components/ui/button';
import { formatMoney } from '@/domain/money';
import { loadAccountDetail } from '@/server/admin/loyalty';
import { requireAdmin } from '@/server/admin-guard';

const KNOWN_REASONS = ['registration_bonus', 'order_cancelled', 'expired'] as const;

export default async function LoyaltyAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'loyalty' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const d = await loadAccountDetail(id);
  if (!d) notFound();
  const num = new Intl.NumberFormat(me.locale);
  const when = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const name = [d.customer.firstName, d.customer.lastName].filter(Boolean).join(' ');
  const reasonText = (reason: string | null) =>
    reason && (KNOWN_REASONS as readonly string[]).includes(reason)
      ? t(`loyalty.reason.${reason}`)
      : (reason ?? '');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3">{name || d.customer.email}</h1>
          {name ? <p className="text-body-sm text-text-muted">{d.customer.email}</p> : null}
        </div>
        <Link href="/admin/loyalty" className={buttonClasses({ variant: 'secondary' })}>
          {t('loyalty.back')}
        </Link>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        {[
          ['available', d.state.available],
          ['pending', d.state.pending],
          ['lifetime', d.state.lifetimeEarned],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-lg border border-border-subtle bg-surface p-4">
            <dt className="text-body-sm text-text-muted">{t(`loyalty.${k}`)}</dt>
            <dd className="text-h4 tabular-nums" data-testid={`account-${k}`}>
              {num.format(v as number)}
            </dd>
            {k !== 'lifetime' ? (
              <dd className="text-body-sm text-text-muted">
                {formatMoney((v as number) * d.config.pointValueBani, 'ro')}
              </dd>
            ) : null}
          </div>
        ))}
      </dl>
      <AdjustForm customerId={d.customer.id} />
      <section className="flex flex-col gap-3">
        <h2 className="text-h5">{t('loyalty.ledger')}</h2>
        {d.rows.length === 0 ? (
          <p className="text-body-sm text-text-muted">{t('loyalty.ledgerEmpty')}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
            <table className="w-full min-w-[40rem] text-left text-body-sm" data-testid="ledger">
              <thead className="border-b border-border-subtle text-text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">{t('loyalty.date')}</th>
                  <th className="px-4 py-3 font-medium">{t('loyalty.type')}</th>
                  <th className="px-4 py-3 font-medium">{t('loyalty.note')}</th>
                  <th className="px-4 py-3 text-right font-medium">{t('loyalty.points')}</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-4 py-3 whitespace-nowrap">{when.format(r.createdAt)}</td>
                    <td className="px-4 py-3">{t(`loyalty.entryType.${r.type}`)}</td>
                    <td className="px-4 py-3 text-text-muted">
                      {[r.orderNumber ? `#${r.orderNumber}` : '', reasonText(r.reason)]
                        .filter(Boolean)
                        .join(' · ')}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-semibold tabular-nums ${r.points < 0 ? 'text-accent-clay' : 'text-accent-pine'}`}
                    >
                      {r.points > 0 ? '+' : ''}
                      {num.format(r.points)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
