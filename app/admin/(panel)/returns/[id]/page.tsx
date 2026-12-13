import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ReturnActions } from '@/components/admin/returns/return-actions';
import { ReturnStatusBadge } from '@/components/admin/returns/status-badge';
import { formatMoney } from '@/domain/money';
import { formatBaniInput } from '@/domain/product-form';
import { returnTransitions } from '@/domain/rma';
import { getReturnDetail } from '@/server/admin/returns';
import { requireAdmin } from '@/server/admin-guard';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export default async function ReturnDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'orders' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const detail = await getReturnDetail((await params).id);
  if (!detail) notFound();
  const { ret, remainingBani, suggestedBani, points } = detail;
  const o = ret.order;
  const money = (bani: number) => formatMoney(bani, me.locale);
  const dateTime = new Intl.DateTimeFormat(me.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Bucharest',
  });
  const canRefund = ret.status === 'RECEIVED' && remainingBani > 0;

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/admin/returns" className="text-body-sm underline underline-offset-2">
          ← {t('returns.detail.back')}
        </Link>
      </div>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-h3" data-testid="return-title">
          {t('returns.detail.title', { number: o.number })}
        </h1>
        <ReturnStatusBadge status={ret.status} label={t(`returns.status.${ret.status}`)} />
        <span className="text-body-sm text-text-muted">{dateTime.format(ret.createdAt)}</span>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex flex-col gap-4">
          <section className={card} aria-label={t('returns.detail.claim')}>
            <h2 className="text-h5">{t('returns.detail.claim')}</h2>
            <dl className="flex flex-col gap-1 text-body-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">{t('returns.detail.reason')}</dt>
                <dd className="text-right" data-testid="return-reason">
                  {ret.reason}
                </dd>
              </div>
              {ret.note ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-text-muted">{t('returns.detail.note')}</dt>
                  <dd className="text-right">{ret.note}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">{t('returns.detail.order')}</dt>
                <dd>
                  <Link href={`/admin/orders/${o.id}`} className="underline underline-offset-2">
                    #{o.number}
                  </Link>
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">{t('returns.detail.customer')}</dt>
                <dd className="text-right">
                  {o.shipFirstName} {o.shipLastName} · {o.email}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">{t('returns.detail.payment')}</dt>
                <dd>{t(`orders.method.${o.paymentMethod}`)}</dd>
              </div>
            </dl>
          </section>

          <section className={card} aria-label={t('returns.detail.items')}>
            <h2 className="text-h5">{t('returns.detail.items')}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[26rem] text-left text-body-sm">
                <thead className="text-caption text-text-muted uppercase">
                  <tr>
                    <th scope="col" className="py-2">
                      {t('returns.detail.product')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      {t('returns.detail.returned')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      {t('returns.detail.line')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {ret.items.map((i) => (
                    <tr key={i.id} className="border-t border-border-subtle">
                      <td className="py-2">
                        <div className="font-medium">{i.orderItem.name}</div>
                        <div className="text-caption text-text-muted">
                          {i.orderItem.sku}
                          {i.orderItem.variantLabel ? ` · ${i.orderItem.variantLabel}` : ''}
                        </div>
                      </td>
                      <td className="py-2 text-right">
                        {i.quantity} / {i.orderItem.quantity}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {money(
                          Math.floor(
                            (i.orderItem.lineTotalBani * i.quantity) / i.orderItem.quantity,
                          ),
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="flex flex-col gap-1 border-t border-border-subtle pt-3 text-body-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">{t('returns.detail.suggested')}</dt>
                <dd>{money(suggestedBani)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-muted">{t('returns.detail.orderRefunded')}</dt>
                <dd>
                  {money(o.refundedBani)} / {money(o.totalBani)}
                </dd>
              </div>
              {ret.status === 'REFUNDED' ? (
                <div
                  className="flex justify-between gap-4 font-semibold"
                  data-testid="return-refunded"
                >
                  <dt>{t('returns.detail.refunded')}</dt>
                  <dd>{money(ret.refundBani)}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className={card} aria-label={t('returns.detail.points')}>
            <h2 className="text-h5">{t('returns.detail.points')}</h2>
            {o.customerId ? (
              <p className="text-body-sm" data-testid="return-points">
                {t('returns.detail.pointsLine', {
                  earned: points.earned,
                  reverted: points.reverted,
                })}
              </p>
            ) : (
              <p className="text-body-sm text-text-muted" data-testid="return-points">
                {t('returns.detail.pointsGuest')}
              </p>
            )}
          </section>
        </div>

        <ReturnActions
          id={ret.id}
          transitions={returnTransitions(ret.status)}
          refund={
            canRefund
              ? {
                  amountInput: formatBaniInput(suggestedBani || remainingBani),
                  remainingInput: formatBaniInput(remainingBani),
                  card: o.paymentMethod === 'CARD',
                }
              : null
          }
        />
      </div>
    </div>
  );
}
