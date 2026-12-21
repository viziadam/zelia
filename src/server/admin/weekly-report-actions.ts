'use server';

import { revalidatePath } from 'next/cache';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { generateWeeklyReport } from '@/server/growth/weekly-report';

/** "Make the report now": the numbers always, the written summary when the AI is connected and within budget. */
export async function generateWeeklyReportAction(): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const t = createTranslator(admin.locale, await loadAdminMessages(admin.locale));
  const out = await generateWeeklyReport();
  await writeAudit({
    adminUserId: admin.id,
    action: 'seo.weekly_report',
    entityType: 'Report',
    after: { week: out.report.week, narrative: out.narrative },
  });
  revalidatePath('/admin/growth/seo-report');
  return {
    ok: true,
    message: t(out.narrative === 'written' ? 'weekly.generated' : 'weekly.generatedNumbers'),
  };
}
