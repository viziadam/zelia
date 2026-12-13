import { getAdminOrNull } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';
import { getInvoicePdf } from '@/server/invoicing/issue';

export const dynamic = 'force-dynamic';

/** The invoice PDF of one order, fetched from the provider on demand (never stored here). */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await getAdminOrNull('orders');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const { id } = await ctx.params;
  const r = await getInvoicePdf(id);
  if (!r.ok) return new Response(r.code, { status: r.code === 'not_found' ? 404 : 409 });
  await writeAudit({
    adminUserId: admin.id,
    action: 'order.invoice.pdf',
    entityType: 'Order',
    entityId: id,
  });
  return new Response(Buffer.from(r.pdf.content), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${r.pdf.filename.replace(/[^\w.-]/g, '_')}"`,
      'Cache-Control': 'no-store',
    },
  });
}
