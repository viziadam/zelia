import { getAdminOrNull } from '@/server/admin-guard';
import { auditExport, exportSubscribersCsv, SUBSCRIBER_STATUSES } from '@/server/admin/newsletter';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const admin = await getAdminOrNull('marketing');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const raw = new URL(request.url).searchParams.get('status');
  const status = SUBSCRIBER_STATUSES.find((s) => s === raw) ?? null;
  const csv = await exportSubscribersCsv(status);
  await auditExport(admin.id, status);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="newsletter-${status?.toLowerCase() ?? 'all'}-${day}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
