'use server';

import { revalidatePath } from 'next/cache';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { requireAdmin } from '@/server/admin-guard';
import { liveReviewDeps, reviewMonth } from '@/server/growth/campaign-report';

const CODES = {
  empty: 'report_empty',
  bad_month: 'report_bad_month',
  not_connected: 'ads_ai_not_connected',
  budget: 'ads_ai_budget',
  failed: 'ads_ai_failed',
  exists: 'report_exists',
} as const;

/** "Review this month now": one small AI call over the month's aggregated numbers; replaces an earlier lesson. */
export async function reviewMonthAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const month = String(fd.get('month') ?? '');
  const r = await reviewMonth(month, await liveReviewDeps(), { force: true });
  if (r.status !== 'done') return { ok: false, errors: {}, code: CODES[r.status] };
  await writeAudit({
    adminUserId: admin.id,
    action: 'campaign_report.review',
    entityType: 'LearningNote',
    entityId: month,
  });
  revalidatePath('/admin/growth/campaign-report');
  return { ok: true };
}
