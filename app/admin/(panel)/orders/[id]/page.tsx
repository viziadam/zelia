import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { OrderActions } from '@/components/admin/orders/order-actions';
import { OrderStatusBadge } from '@/components/admin/orders/status-badge';
import { NewReturnForm } from '@/components/admin/returns/new-return-form';
import { ReturnStatusBadge } from '@/components/admin/returns/status-badge';
import { InvoicePanel } from '@/components/admin/orders/invoice-panel';
import { SupplierPanel } from '@/components/admin/orders/supplier-panel';
import { Badge } from '@/components/ui';
import { formatBaniInput } from '@/domain/product-form';
import { formatMoney } from '@/domain/money';
import { DEFAULT_CARRIER } from '@/domain/order-tracking';
import type { OrderStatus } from '@/domain/order-state';
import { canInvoice, invoiceState } from '@/domain/invoicing';
import { FORWARD_MAX_ATTEMPTS, canForward } from '@/domain/supplier';
import { getOrderDetail } from '@/server/admin/orders';
import { returnFormData, returnsForOrder } from '@/server/admin/returns';
import { getInvoicingSetup } from '@/server/invoicing';
import { getSupplierConfig } from '@/server/suppliers';
import { requireAdmin } from '@/server/admin-guard';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4';

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'orders' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const detail = await getOrderDetail(id);
  if (!detail) notFound();
  const { order: o, transitions, refundable, refundTodo, actors } = detail;
  const [returnForm, orderReturns] = await Promise.all([
    returnFormData(o.id),
    returnsForOrder(o.id),
  ]);
  const status = o.status as OrderStatus;
  const money = (bani: number) => formatMoney(bani, me.locale);
  const dateTime = (d: Date) =>
    new Intl.DateTimeFormat(me.locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Europe/Bucharest',
    }).format(d);
  const discounts =
    o.promotionDiscountBani + o.volumeDiscountBani + o.couponDiscountBani + o.pointsDiscountBani;
  const cardPaid = o.paymentMethod === 'CARD' && refundable > 0;
  const supplier = await getSupplierConfig();
  const forwardable = canForward(o).ok;
  const invoicing = (await getInvoicingSetup()).config;
  const invoiceCan = canInvoice(o);

  const resend: ('order_confirmation' | 'order_shipped' | 'order_cancelled')[] = [];
  if (status !== 'NEW' && status !== 'AWAITING_PAYMENT') resend.push('order_confirmation');
  if (o.trackingNumber && ['SHIPPED', 'DELIVERED', 'CLOSED'].includes(status))
    resend.push('order_shipped');
  if (status === 'CANCELLED') resend.push('order_cancelled');

  const describe = (e: (typeof o.events)[number]): string => {
    const data = (e.data ?? {}) as Record<string, unknown>;
    switch (e.type) {
      case 'STATUS_CHANGE':
        return t('orders.event.statusChange', {
          from: e.fromStatus ? t(`orders.status.${e.fromStatus}`) : '–',
          to: e.toStatus ? t(`orders.status.${e.toStatus}`) : '–',
        });
      case 'EMAIL':
        return t('orders.event.email', {
          kind: t(`orders.emailKind.${String(data.kind)}`),
          result: t(`orders.emailResult.${String(data.status)}`),
        });
      case 'PAYMENT':
        if (e.message === 'refunded_manual')
          return t('orders.event.refundedManual', { amount: money(Number(data.amountBani) || 0) });
        if (e.message === 'refunded' || e.message === 'partially_refunded')
          return t(`orders.event.${e.message}`, {
            amount: money(Number(data.amountBani) || 0),
          });
        return e.message;
      case 'INTEGRATION':
        if (e.message === 'forward_failed')
          return t('orders.event.forwardFailed', {
            attempt: Number(data.attempt) || 0,
            max: FORWARD_MAX_ATTEMPTS,
          });
        if (e.message === 'supplier_cancelled') return t('orders.event.supplierCancelled');
        if (e.message === 'invoice_issued')
          return t('orders.event.invoiceIssued', { number: String(data.invoiceNumber ?? '–') });
        if (e.message === 'invoice_cancelled')
          return t('orders.event.invoiceCancelled', { number: String(data.cancelNumber ?? '–') });
        if (e.message === 'invoice_failed' || e.message === 'invoice_cancel_failed')
          return t(
            `orders.event.${e.message === 'invoice_failed' ? 'invoiceFailed' : 'invoiceCancelFailed'}`,
            {
              code: String(data.code ?? ''),
            },
          );
        return e.message === 'refund_failed' ? t('orders.event.refundFailed') : e.message;
      case 'NOTE':
        if (e.message === 'return_refunded')
          return t('orders.event.return_refunded', {
            amount: money(Number(data.amountBani) || 0),
            points: Number(data.pointsReverted) || 0,
          });
        if (e.message.startsWith('return_'))
          return t(`orders.event.${e.message}`, { units: Number(data.units) || 0 });
        if (e.message === 'withdrawal_requested') {
          const action = String(data.action ?? '');
          const outcome =
            action === 'start_return'
              ? t('orders.event.withdrawalStarted')
              : action === 'already'
                ? t('orders.event.withdrawalAlready')
                : t('orders.event.withdrawalNoted');
          return `${t('orders.event.withdrawalRequested')} ${outcome}${data.late === true ? ` ${t('orders.event.withdrawalLate')}` : ''}`;
        }
        return e.message === 'tracking_updated'
          ? t('orders.event.trackingUpdated', { number: String(data.trackingNumber ?? '') })
          : e.message;
      default:
        return e.message;
    }
  };
  const actor = (e: (typeof o.events)[number]) =>
    e.actorType === 'admin'
      ? (actors.get(e.actorId ?? '') ?? t('orders.event.admin'))
      : t(`orders.event.${e.actorType === 'customer' ? 'customer' : 'system'}`);

  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-4 ${strong ? 'text-body font-semibold' : ''}`}>
      <dt className={strong ? '' : 'text-text-muted'}>{label}</dt>
      <dd className="text-right">{value}</dd>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href="/admin/orders" className="text-body-sm underline underline-offset-2">
          ← {t('orders.detail.back')}
        </Link>
      </div>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-h3" data-testid="order-title">
          {t('orders.detail.title', { number: o.number })}
        </h1>
        <OrderStatusBadge status={status} label={t(`orders.status.${status}`)} />
        <Badge variant={o.paymentStatus === 'PAID' ? 'new' : 'info'}>
          {t(`orders.paymentStatus.${o.paymentStatus}`)}
        </Badge>
        <span className="text-body-sm text-text-muted">{dateTime(o.placedAt)}</span>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <section className={card} aria-label={t('orders.detail.items')}>
            <h2 className="text-h5">{t('orders.detail.items')}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[30rem] text-left text-body-sm">
                <thead className="text-caption text-text-muted uppercase">
                  <tr>
                    <th scope="col" className="py-2">
                      {t('orders.detail.product')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      {t('orders.detail.qty')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      {t('orders.detail.unit')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      {t('orders.detail.line')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {o.items.map((i) => (
                    <tr key={i.id} className="border-t border-border-subtle">
                      <td className="py-2">
                        <div className="font-medium">{i.name}</div>
                        <div className="text-caption text-text-muted">
                          {i.sku}
                          {i.variantLabel ? ` · ${i.variantLabel}` : ''}
                        </div>
                      </td>
                      <td className="py-2 text-right">{i.quantity}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {money(i.unitPriceBani)}
                      </td>
                      <td className="py-2 text-right whitespace-nowrap">
                        {money(i.lineTotalBani)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="flex flex-col gap-1 border-t border-border-subtle pt-3 text-body-sm">
              {row(t('orders.detail.subtotal'), money(o.subtotalBani))}
              {discounts > 0 ? row(t('orders.detail.discounts'), `−${money(discounts)}`) : null}
              {row(
                `${t('orders.detail.shipping')} (${o.shippingMethodName})`,
                money(o.shippingBani),
              )}
              {o.codFeeBani > 0 ? row(t('orders.detail.codFee'), money(o.codFeeBani)) : null}
              {row(t('orders.detail.total'), money(o.totalBani), true)}
              {o.vatIncludedBani > 0
                ? row(
                    t('orders.detail.vatIncluded', { rate: o.vatRateBps / 100 }),
                    money(o.vatIncludedBani),
                  )
                : null}
              {o.refundedBani > 0
                ? row(t('orders.detail.refunded'), `−${money(o.refundedBani)}`)
                : null}
            </dl>
            {o.vatNote ? <p className="text-caption text-text-muted">{o.vatNote}</p> : null}
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            <section className={card} aria-label={t('orders.detail.customer')}>
              <h2 className="text-h5">{t('orders.detail.customer')}</h2>
              <address className="text-body-sm not-italic">
                <div className="font-medium">
                  {o.shipFirstName} {o.shipLastName}
                </div>
                <div>{o.shipStreet}</div>
                {o.shipDetails ? <div>{o.shipDetails}</div> : null}
                <div>
                  {o.shipPostalCode} {o.shipCity}, {o.shipCounty}
                </div>
                <div className="mt-2">
                  <a href={`mailto:${o.email}`} className="underline underline-offset-2">
                    {o.email}
                  </a>
                </div>
                <div>{o.phone}</div>
              </address>
              <p className="text-caption text-text-muted">
                {t('orders.detail.language')}: {o.locale.toUpperCase()}
                {o.customer
                  ? ` · ${t('orders.detail.registered')}`
                  : ` · ${t('orders.detail.guest')}`}
              </p>
              {o.channel ? (
                <p className="text-caption text-text-muted" data-testid="order-channel">
                  {t('orders.detail.source')}: {t(`orders.channel.${o.channel}`)}
                  {o.utmSource || o.utmMedium || o.utmCampaign
                    ? ` (${[o.utmSource, o.utmMedium, o.utmCampaign].filter(Boolean).join(' / ')})`
                    : ''}
                </p>
              ) : null}
            </section>
            <section className={card} aria-label={t('orders.detail.payment')}>
              <h2 className="text-h5">{t('orders.detail.payment')}</h2>
              <dl className="flex flex-col gap-1 text-body-sm">
                {row(t('orders.detail.method'), t(`orders.method.${o.paymentMethod}`))}
                {row(
                  t('orders.detail.paymentStatus'),
                  t(`orders.paymentStatus.${o.paymentStatus}`),
                )}
                {o.stripePaymentIntentId ? row('Stripe', o.stripePaymentIntentId) : null}
                {o.paidAt ? row(t('orders.detail.paidAt'), dateTime(o.paidAt)) : null}
                {o.expectedDeliveryDate
                  ? row(
                      t('orders.detail.expected'),
                      new Intl.DateTimeFormat(me.locale, {
                        dateStyle: 'medium',
                        timeZone: 'UTC',
                      }).format(o.expectedDeliveryDate),
                    )
                  : null}
                {o.trackingNumber ? row(t('orders.tracking.number'), o.trackingNumber) : null}
                {o.carrier ? row(t('orders.tracking.carrier'), o.carrier) : null}
              </dl>
            </section>
          </div>

          <section
            className={card}
            aria-label={t('returns.panel.title')}
            data-testid="order-returns"
          >
            <h2 className="text-h5">{t('returns.panel.title')}</h2>
            {orderReturns.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {orderReturns.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 text-body-sm">
                    <ReturnStatusBadge status={r.status} label={t(`returns.status.${r.status}`)} />
                    <Link
                      href={`/admin/returns/${r.id}`}
                      className="underline underline-offset-2"
                      data-testid="order-return-link"
                    >
                      {r.reason}
                    </Link>
                    {r.refundBani > 0 ? (
                      <span className="text-text-muted">{money(r.refundBani)}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {returnForm?.canRequest ? (
              <details data-testid="new-return">
                <summary className="cursor-pointer text-body-sm font-medium">
                  {t('returns.panel.add')}
                </summary>
                <div className="mt-3">
                  <NewReturnForm
                    orderId={o.id}
                    lines={returnForm.lines.map((l) => ({
                      id: l.id,
                      name: l.name,
                      detail: [l.sku, l.variantLabel].filter(Boolean).join(' · '),
                      returnable: l.returnable,
                    }))}
                  />
                </div>
              </details>
            ) : orderReturns.length === 0 ? (
              <p className="text-body-sm text-text-muted">{t('returns.panel.notAvailable')}</p>
            ) : null}
          </section>

          <section className={card} aria-label={t('orders.timeline.title')}>
            <h2 className="text-h5">{t('orders.timeline.title')}</h2>
            {o.events.length === 0 ? (
              <p className="text-body-sm text-text-muted">{t('orders.timeline.empty')}</p>
            ) : null}
            <ol className="flex flex-col gap-3" data-testid="order-timeline">
              {[...o.events].reverse().map((e) => (
                <li
                  key={e.id}
                  className="flex gap-3 border-l-2 border-border-control pl-3 text-body-sm"
                >
                  <div className="min-w-0">
                    <div>{describe(e)}</div>
                    <div className="text-caption text-text-muted">
                      {dateTime(e.createdAt)} · {actor(e)}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <SupplierPanel
            id={o.id}
            adapterId={supplier.adapterId}
            forwardedAt={o.supplierForwardedAt?.toISOString() ?? null}
            externalId={o.supplierExternalId}
            canForward={forwardable}
            attempts={o.forwardAttempts}
            maxAttempts={FORWARD_MAX_ATTEMPTS}
            error={o.forwardError}
            sheetUrl={
              status === 'NEW' || status === 'AWAITING_PAYMENT'
                ? null
                : `/api/admin/orders/${o.id}/supplier-sheet`
            }
          />
          <InvoicePanel
            id={o.id}
            state={invoiceState(o)}
            canIssue={invoiceCan.ok}
            reason={invoiceCan.ok ? null : invoiceCan.reason}
            invoiceNumber={o.invoiceNumber}
            cancelNumber={o.invoiceCancelNumber}
            issuedAt={o.invoiceIssuedAt ? dateTime(o.invoiceIssuedAt) : null}
            cancelledAt={o.invoiceCancelledAt ? dateTime(o.invoiceCancelledAt) : null}
            provider={invoicing.adapterId !== 'noop'}
          />
          <OrderActions
            id={o.id}
            status={status}
            transitions={transitions}
            tracking={{
              number: o.trackingNumber ?? '',
              carrier: o.carrier ?? DEFAULT_CARRIER,
              url: o.trackingUrl ?? '',
            }}
            refundable={refundable}
            refundableInput={formatBaniInput(refundable)}
            refundTodo={refundTodo}
            cardPaid={cardPaid}
            resend={resend}
            note={o.internalNote ?? ''}
          />
        </div>
      </div>
    </div>
  );
}
