import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { CustomerPanels } from '@/components/admin/customers/customer-panels';
import { OrderStatusBadge } from '@/components/admin/orders/status-badge';
import { Badge } from '@/components/ui';
import { formatMoney } from '@/domain/money';
import type { OrderStatus } from '@/domain/order-state';
import { getCustomerDetail } from '@/server/admin/customers';
import { requireAdmin } from '@/server/admin-guard';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'customers' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const detail = await getCustomerDetail((await params).id);
  if (!detail) notFound();
  const { customer: c, spend, points, newsletterStatus } = detail;
  const money = (bani: number) => formatMoney(bani, me.locale);
  const date = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'medium',
    timeZone: 'Europe/Bucharest',
  });
  const anonymized = c.anonymizedAt !== null;
  const name = [c.firstName, c.lastName].filter(Boolean).join(' ');
  const stat = (label: string, value: string, testId: string) => (
    <div className="rounded-lg border border-border-subtle bg-surface p-4">
      <dt className="text-body-sm text-text-muted">{label}</dt>
      <dd className="text-h4 tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/admin/customers" className="text-body-sm underline underline-offset-2">
          ← {t('customers.detail.back')}
        </Link>
      </div>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-h3" data-testid="customer-title">
          {anonymized ? t('customers.detail.anonymizedTitle') : name || c.email}
        </h1>
        {anonymized ? <Badge variant="info">{t('customers.detail.anonymized')}</Badge> : null}
        {c.tags.map((tag) => (
          <Badge key={tag} variant="info">
            {tag}
          </Badge>
        ))}
      </header>

      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stat(t('customers.detail.orders'), String(spend.orders), 'customer-orders')}
        {stat(t('customers.detail.spent'), money(spend.spentBani), 'customer-spent')}
        {stat(t('customers.detail.points'), String(points.available), 'customer-points')}
        {stat(t('customers.detail.pending'), String(points.pending), 'customer-pending')}
      </dl>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-4">
          {anonymized ? null : (
            <section className={card} aria-label={t('customers.detail.profile')}>
              <h2 className="text-h5">{t('customers.detail.profile')}</h2>
              <dl className="flex flex-col gap-1 text-body-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">{t('customers.detail.email')}</dt>
                  <dd>{c.email}</dd>
                </div>
                {c.phone ? (
                  <div className="flex justify-between gap-4">
                    <dt className="text-text-muted">{t('customers.detail.phone')}</dt>
                    <dd>{c.phone}</dd>
                  </div>
                ) : null}
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">{t('customers.detail.language')}</dt>
                  <dd>{c.locale.toUpperCase()}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">{t('customers.detail.newsletter')}</dt>
                  <dd data-testid="customer-newsletter">
                    {newsletterStatus || c.newsletterOptIn
                      ? t(`newsletter.status.${newsletterStatus ?? 'ACTIVE'}`)
                      : t('customers.notSubscribed')}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">{t('customers.detail.since')}</dt>
                  <dd>{date.format(c.createdAt)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">{t('customers.detail.reviews')}</dt>
                  <dd>{c._count.reviews}</dd>
                </div>
              </dl>
              {c.addresses.length > 0 ? (
                <div className="flex flex-col gap-2 border-t border-border-subtle pt-3">
                  <h3 className="text-body-sm font-medium">{t('customers.detail.addresses')}</h3>
                  {c.addresses.map((a) => (
                    <address key={a.id} className="text-body-sm not-italic text-text-muted">
                      {a.firstName} {a.lastName}, {a.street}, {a.postalCode} {a.city}, {a.county}
                    </address>
                  ))}
                </div>
              ) : null}
            </section>
          )}

          <section className={card} aria-label={t('customers.detail.orderHistory')}>
            <h2 className="text-h5">{t('customers.detail.orderHistory')}</h2>
            {c.orders.length === 0 ? (
              <p className="text-body-sm text-text-muted">{t('customers.detail.noOrders')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table
                  className="w-full min-w-[26rem] text-left text-body-sm"
                  data-testid="customer-orders-table"
                >
                  <thead className="text-caption text-text-muted uppercase">
                    <tr>
                      <th scope="col" className="py-2">
                        {t('orders.col.number')}
                      </th>
                      <th scope="col" className="py-2">
                        {t('orders.col.date')}
                      </th>
                      <th scope="col" className="py-2">
                        {t('orders.col.status')}
                      </th>
                      <th scope="col" className="py-2 text-right">
                        {t('orders.col.total')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.orders.map((o) => (
                      <tr key={o.id} className="border-t border-border-subtle">
                        <td className="py-2 font-medium">
                          <Link
                            href={`/admin/orders/${o.id}`}
                            className="underline underline-offset-2"
                          >
                            #{o.number}
                          </Link>
                        </td>
                        <td className="py-2 whitespace-nowrap">{date.format(o.placedAt)}</td>
                        <td className="py-2">
                          <OrderStatusBadge
                            status={o.status as OrderStatus}
                            label={t(`orders.status.${o.status}`)}
                          />
                        </td>
                        <td className="py-2 text-right whitespace-nowrap">{money(o.totalBani)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <CustomerPanels
          id={c.id}
          tags={c.tags}
          anonymized={anonymized}
          deletionRequested={c.deletionRequestedAt !== null}
        />
      </div>
    </div>
  );
}
