import { escapeHtml } from '@/domain/email-layout';
import { orderSheetCsv, orderSheetLines } from '@/domain/supplier';
import { getStoreInfo } from '@/server/store-settings';
import { resolveMail } from '@/server/email/transport';
import type { SupplierAdapter } from './adapter';

/** Sends the order sheet (text + CSV attachment) to the supplier's address. */
export function createEmailAdapter(config: { email: string }): SupplierAdapter {
  return {
    id: 'email',
    async testConnection() {
      const { brandName } = await getStoreInfo();
      const { transport } = await resolveMail(brandName);
      if (!config.email) return { ok: false, detail: 'no_supplier_email' };
      if (!transport) return { ok: false, detail: 'no_transport' };
      return { ok: true, detail: transport.kind };
    },
    async forwardOrder(order) {
      if (!config.email) throw new Error('No supplier e-mail address is configured');
      const { brandName } = await getStoreInfo();
      const { transport, from, bcc } = await resolveMail(brandName);
      if (!transport) throw new Error('No e-mail transport configured');
      const lines = orderSheetLines(order);
      await transport.send({
        to: config.email,
        from,
        ...(bcc ? { bcc } : {}),
        subject: `${brandName} – order ${order.orderNumber}`,
        text: lines.join('\n'),
        html: `<pre style="font-family:inherit;font-size:14px;line-height:20px">${escapeHtml(lines.join('\n'))}</pre>`,
        attachments: [
          {
            filename: `order-${order.orderNumber}.csv`,
            content: orderSheetCsv(order),
            contentType: 'text/csv; charset=utf-8',
          },
        ],
      });
      return { externalId: String(order.orderNumber), status: 'sent' };
    },
  };
}
