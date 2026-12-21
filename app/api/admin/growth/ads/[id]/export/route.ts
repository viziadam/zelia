import { getAdminOrNull } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';
import { exportProposal, liveAdDeps } from '@/server/growth/ads';

export const dynamic = 'force-dynamic';

/** The Google Ads Editor file of an approved proposal: every campaign, ad group, keyword and ad is Paused. */
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await getAdminOrNull('growth');
  if (!admin) return new Response('Unauthorized', { status: 401 });
  const { id } = await ctx.params;
  const r = await exportProposal(id, await liveAdDeps());
  if (r.status === 'not_found') return new Response('Not found', { status: 404 });
  if (r.status !== 'ok') return new Response('Not available', { status: 409 });
  await writeAudit({
    adminUserId: admin.id,
    action: 'ad_proposal.export',
    entityType: 'AdProposal',
    entityId: id,
  });
  return new Response(r.csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${r.filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}
