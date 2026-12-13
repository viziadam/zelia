import { buildForwardPayload, orderSheetCsv } from '@/domain/supplier';
import { getAdminOrNull } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

export const dynamic = 'force-dynamic';

/** The supplier order sheet (CSV) of one order: what the manual adapter hands to the operator. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await getAdminOrNull('orders');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const { id } = await ctx.params;
  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: { orderBy: { id: 'asc' } } },
  });
  if (!order) return new Response('Not found', { status: 404 });
  await writeAudit({
    adminUserId: admin.id,
    action: 'order.supplier_sheet',
    entityType: 'Order',
    entityId: id,
  });
  return new Response(orderSheetCsv(buildForwardPayload(order)), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="order-${order.number}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
