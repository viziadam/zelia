import { parseOrderListParams } from '@/domain/order-list';
import { exportOrdersCsv } from '@/server/admin/orders';
import { getAdminOrNull } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const admin = await getAdminOrNull('orders');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const csv = await exportOrdersCsv(parseOrderListParams(params));
  await writeAudit({ adminUserId: admin.id, action: 'order.export', after: params });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="orders-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
