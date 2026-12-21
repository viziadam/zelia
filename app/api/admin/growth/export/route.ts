import { toCsv } from '@/domain/csv';
import { dailyCsvRows, parseOverviewParams, topCsvRows } from '@/domain/growth/overview';
import { getAdminOrNull } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';
import { loadOverviewInput, loadTop } from '@/server/growth/overview';

export const dynamic = 'force-dynamic';

const KINDS = ['daily', 'query', 'page'] as const;

/** CSV of the overview: the daily table, or the top queries / pages of the period. */
export async function GET(request: Request) {
  const admin = await getAdminOrNull('growth');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const q = new URL(request.url).searchParams;
  const kind = KINDS.find((k) => k === q.get('kind'));
  if (!kind) return new Response('Not found', { status: 404 });
  const { days, locale } = parseOverviewParams({
    days: q.get('days') ?? undefined,
    locale: q.get('locale') ?? undefined,
  });
  const rows =
    kind === 'daily'
      ? dailyCsvRows(await loadOverviewInput(days, locale))
      : topCsvRows(kind, await loadTop(kind, days, locale, 500));
  await writeAudit({
    adminUserId: admin.id,
    action: 'growth.export',
    entityType: 'GrowthOverview',
    entityId: kind,
    after: { days, locale, rows: rows.length - 1 },
  });
  return new Response(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="growth-${kind}-${days}d-${locale}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
