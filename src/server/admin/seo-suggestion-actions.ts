'use server';

import { revalidatePath } from 'next/cache';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { runSeoDaily } from '@/server/ai/seo-daily';

/** The "generate now" run: the five biggest opportunities, answered at once (full price, a few cents). */
const NOW_LIMIT = 5;

export async function generateSeoSuggestionsAction(): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'content' });
  const t = createTranslator(admin.locale, await loadAdminMessages(admin.locale));
  const r = await runSeoDaily({ now: true, limit: NOW_LIMIT });
  if (r.stopped === 'not_connected') return { ok: false, errors: {}, code: 'seo_not_connected' };
  if (r.created + r.gateFailed + r.failed === 0 && r.stopped)
    return { ok: false, errors: {}, code: 'seo_budget' };
  await writeAudit({
    adminUserId: admin.id,
    action: 'seo.generate',
    entityType: 'Recommendation',
    after: { planned: r.planned, created: r.created, gateFailed: r.gateFailed, failed: r.failed },
  });
  revalidatePath('/admin/growth/recommendations');
  revalidatePath('/admin/growth/opportunities');
  return {
    ok: true,
    message: t('opp.generated', {
      created: r.created,
      gateFailed: r.gateFailed,
      planned: r.planned,
    }),
  };
}
