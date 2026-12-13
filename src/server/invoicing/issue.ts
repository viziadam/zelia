import { randomUUID } from 'node:crypto';
import type { Prisma } from '@/generated/prisma/client';
import {
  buildInvoiceDraft,
  canInvoice,
  isInvoicePending,
  INVOICE_PENDING_PREFIX,
  type InvoiceOrderInput,
} from '@/domain/invoicing';
import { renderInvoiceEmail } from '@/domain/invoice-email';
import type { VatMode } from '@/domain/vat';
import type { AppLocale } from '@/i18n/routing';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { emailColors, loadEmailTranslator } from '@/server/email/shared';
import { resolveMail } from '@/server/email/transport';
import { recordRun } from '@/server/suppliers/runs';
import { getStoreInfo } from '@/server/store-settings';
import { InvoicingError, type InvoicePdf } from './adapter';
import { getInvoicingAdapter } from './index';

/** A claim older than this is a crashed request, not a running one. */
const CLAIM_TTL_MS = 5 * 60_000;

export type InvoiceActor = { adminId: string | null; ip?: string | null };
export type InvoiceFailure =
  | 'not_found'
  | 'already_invoiced'
  | 'cancelled'
  | 'not_payable'
  | 'in_progress'
  | 'no_items'
  | 'totals_mismatch'
  | 'not_invoiced'
  | 'already_cancelled'
  | 'no_pdf'
  | (string & {});

const pendingClaim = () => `${INVOICE_PENDING_PREFIX}${Date.now()}:${randomUUID()}`;
const claimIsStale = (id: string, now = Date.now()) => {
  const ms = Number(id.slice(INVOICE_PENDING_PREFIX.length).split(':')[0]);
  return !Number.isFinite(ms) || now - ms > CLAIM_TTL_MS;
};
const failureCode = (e: unknown): string => (e instanceof InvoicingError ? e.code : 'unknown');

async function event(orderId: string, message: string, data: Record<string, unknown>) {
  await prisma.orderEvent.create({
    data: {
      orderId,
      type: 'INTEGRATION',
      message,
      data: data as Prisma.InputJsonObject,
      actorType: 'system',
    },
  });
}

/**
 * Issues the invoice of an order through the active adapter. Safe against double clicks and
 * parallel requests: the order is claimed first, so the provider is called at most once per invoice.
 */
export async function issueInvoice(
  orderId: string,
  actor: InvoiceActor,
  opts: { sendEmail?: boolean } = {},
): Promise<
  | { ok: true; status: 'issued' | 'manual'; invoiceNumber: string | null; emailed: boolean }
  | { ok: false; code: InvoiceFailure }
> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: { orderBy: { id: 'asc' } } },
  });
  if (!order) return { ok: false, code: 'not_found' };
  if (isInvoicePending(order.invoiceId) && !claimIsStale(order.invoiceId!))
    return { ok: false, code: 'in_progress' };
  const can = canInvoice({
    ...order,
    invoiceId: isInvoicePending(order.invoiceId) ? null : order.invoiceId,
  });
  if (!can.ok) return { ok: false, code: can.reason };

  const { seller } = await getStoreInfo();
  const input: InvoiceOrderInput = {
    ...order,
    vatMode: order.vatMode as VatMode,
    paymentMethod: order.paymentMethod === 'CARD' ? 'CARD' : 'COD',
    items: order.items,
  };
  const built = buildInvoiceDraft({
    order: input,
    seller,
    now: new Date(),
    shippedAt: order.shippedAt,
    timeZone: SHOP_TIME_ZONE,
  });
  if (!built.ok) return { ok: false, code: built.code };

  const claim = pendingClaim();
  const claimed = await prisma.order.updateMany({
    where: { id: order.id, invoiceId: order.invoiceId },
    data: { invoiceId: claim },
  });
  if (claimed.count !== 1) return { ok: false, code: 'in_progress' };

  const { adapter } = await getInvoicingAdapter();
  try {
    const result = await adapter.createInvoice(built.draft);
    await prisma.order.update({
      where: { id: order.id },
      data: {
        invoiceId: result.invoiceId,
        invoiceNumber: result.invoiceNumber,
        invoiceUrl: result.url,
        invoiceIssuedAt: new Date(),
        invoiceCancelledAt: null,
        invoiceCancelNumber: null,
      },
    });
    await event(order.id, 'invoice_issued', {
      adapter: adapter.id,
      status: result.status,
      invoiceNumber: result.invoiceNumber,
      adminId: actor.adminId,
    });
    await writeAudit({
      adminUserId: actor.adminId,
      action: 'order.invoice.issue',
      entityType: 'order',
      entityId: order.id,
      after: { adapter: adapter.id, invoiceNumber: result.invoiceNumber },
      ip: actor.ip,
    });
    await recordRun({
      connection: 'INVOICING',
      job: 'invoice',
      ok: true,
      stats: { orderNumber: order.number, adapter: adapter.id },
    });
    const emailed =
      result.status === 'issued' && opts.sendEmail !== false
        ? (await sendInvoiceEmail(order.id)) === 'sent'
        : false;
    return { ok: true, status: result.status, invoiceNumber: result.invoiceNumber, emailed };
  } catch (e) {
    const code = failureCode(e);
    await prisma.order.updateMany({
      where: { id: order.id, invoiceId: claim },
      data: { invoiceId: null },
    });
    await event(order.id, 'invoice_failed', { adapter: adapter.id, code });
    await recordRun({
      connection: 'INVOICING',
      job: 'invoice',
      ok: false,
      error: code,
      logs: [
        { level: 'error', message: 'invoice_failed', data: { orderNumber: order.number, code } },
      ],
    });
    return { ok: false, code };
  }
}

/** Issues the cancelling (storno) invoice of an issued invoice. */
export async function cancelInvoice(
  orderId: string,
  actor: InvoiceActor,
): Promise<{ ok: true; cancelNumber: string | null } | { ok: false; code: InvoiceFailure }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, code: 'not_found' };
  if (!order.invoiceId || isInvoicePending(order.invoiceId))
    return { ok: false, code: 'not_invoiced' };
  if (order.invoiceCancelledAt) return { ok: false, code: 'already_cancelled' };
  const { adapter } = await getInvoicingAdapter();
  try {
    const { cancelNumber } = await adapter.cancelInvoice({
      invoiceId: order.invoiceId,
      invoiceNumber: order.invoiceNumber,
    });
    await prisma.order.update({
      where: { id: order.id },
      data: { invoiceCancelledAt: new Date(), invoiceCancelNumber: cancelNumber },
    });
    await event(order.id, 'invoice_cancelled', {
      adapter: adapter.id,
      invoiceNumber: order.invoiceNumber,
      cancelNumber,
      adminId: actor.adminId,
    });
    await writeAudit({
      adminUserId: actor.adminId,
      action: 'order.invoice.cancel',
      entityType: 'order',
      entityId: order.id,
      after: { invoiceNumber: order.invoiceNumber, cancelNumber },
      ip: actor.ip,
    });
    await recordRun({ connection: 'INVOICING', job: 'invoice_cancel', ok: true });
    return { ok: true, cancelNumber };
  } catch (e) {
    const code = failureCode(e);
    await event(order.id, 'invoice_cancel_failed', { adapter: adapter.id, code });
    await recordRun({ connection: 'INVOICING', job: 'invoice_cancel', ok: false, error: code });
    return { ok: false, code };
  }
}

/** The invoice PDF from the provider (null: manual invoicing has none). */
export async function getInvoicePdf(
  orderId: string,
): Promise<{ ok: true; pdf: InvoicePdf } | { ok: false; code: InvoiceFailure }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) return { ok: false, code: 'not_found' };
  if (!order.invoiceId || isInvoicePending(order.invoiceId))
    return { ok: false, code: 'not_invoiced' };
  const { adapter } = await getInvoicingAdapter();
  try {
    const pdf = await adapter.getPdf({
      invoiceId: order.invoiceId,
      invoiceNumber: order.invoiceNumber,
    });
    return pdf ? { ok: true, pdf } : { ok: false, code: 'no_pdf' };
  } catch (e) {
    return { ok: false, code: failureCode(e) };
  }
}

/** Mails the invoice (with the PDF) to the customer in the order's language. Never throws. */
export async function sendInvoiceEmail(orderId: string): Promise<'sent' | 'failed' | 'skipped'> {
  try {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order || !order.invoiceId || isInvoicePending(order.invoiceId)) return 'skipped';
    const pdf = await getInvoicePdf(orderId);
    if (!pdf.ok) return 'skipped';
    const locale = order.locale as AppLocale;
    const { brandName: brand } = await getStoreInfo();
    const mail = renderInvoiceEmail({
      locale,
      brand,
      orderNumber: order.number,
      firstName: order.shipFirstName,
      invoiceNumber: order.invoiceNumber,
      hasPdf: true,
      t: await loadEmailTranslator(locale),
      colors: emailColors,
    });
    const { transport, from, bcc } = await resolveMail(brand);
    let status: 'sent' | 'failed' = 'sent';
    let detail: string | null = null;
    if (!transport) {
      status = 'failed';
      detail = 'No e-mail transport configured';
    } else {
      try {
        await transport.send({
          to: order.email,
          from,
          ...(bcc ? { bcc } : {}),
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          attachments: [
            {
              filename: pdf.pdf.filename,
              content: Buffer.from(pdf.pdf.content).toString('base64'),
              contentType: 'application/pdf',
              encoding: 'base64',
            },
          ],
        });
      } catch (err) {
        status = 'failed';
        detail = err instanceof Error ? err.message.slice(0, 300) : 'Unknown error';
      }
    }
    await prisma.orderEvent.create({
      data: {
        orderId: order.id,
        type: 'EMAIL',
        message: `invoice: ${status}`,
        data: {
          kind: 'invoice',
          status,
          to: order.email,
          subject: mail.subject,
          locale,
          transport: transport?.kind ?? 'none',
          ...(detail ? { error: detail } : {}),
        },
        actorType: 'system',
      },
    });
    return status;
  } catch (err) {
    console.error(
      `[email] invoice for order ${orderId} could not be processed:`,
      err instanceof Error ? err.message : 'unknown error',
    );
    return 'failed';
  }
}
