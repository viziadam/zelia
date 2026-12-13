import { getAdminOrNull } from '@/server/admin-guard';
import { exportCustomerForAdmin } from '@/server/admin/customers';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await getAdminOrNull('customers');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const data = await exportCustomerForAdmin(admin.id, (await ctx.params).id);
  if (!data) return new Response('Not found', { status: 404 });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="customer-${(await ctx.params).id}.json"`,
      'Cache-Control': 'no-store',
    },
  });
}
