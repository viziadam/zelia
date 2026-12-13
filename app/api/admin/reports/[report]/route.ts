import { toCsv } from '@/domain/csv';
import { getAdminOrNull } from '@/server/admin-guard';
import { readReportParams } from '@/server/admin/report-params';
import { CSV_REPORTS, reportCsvRows, type CsvReport } from '@/server/admin/reports';
import { writeAudit } from '@/server/audit';

export const dynamic = 'force-dynamic';

/** CSV of one report for the period in the query (`month=2026-11` or `from=…&to=…`). Owner only. */
export async function GET(request: Request, ctx: { params: Promise<{ report: string }> }) {
  const admin = await getAdminOrNull('reports');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const { report } = await ctx.params;
  if (!(CSV_REPORTS as readonly string[]).includes(report))
    return new Response('Not found', { status: 404 });
  const params = readReportParams(Object.fromEntries(new URL(request.url).searchParams));
  if (!params.range) return new Response('Invalid period', { status: 400 });
  const locale = admin.locale === 'en' ? 'en' : 'hu';
  const rows = await reportCsvRows(
    report as CsvReport,
    params.range,
    locale,
    locale === 'en' ? 'No category' : 'Kategória nélkül',
  );
  await writeAudit({
    adminUserId: admin.id,
    action: 'report.export',
    entityType: 'Report',
    entityId: report,
    after: { period: params.slug, rows: rows.length - 1 },
  });
  return new Response(toCsv(rows), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${report}-${params.slug}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
