'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { generateDailySummary } from '@/server/ai/daily-summary';

/** "Generate now": a few hundred tokens on the cheapest model, inside the monthly AI budget. */
export async function generateSummaryAction(): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const r = await generateDailySummary(admin.locale === 'en' ? 'en' : 'hu');
  if (r !== 'done') return { ok: false, errors: {}, code: `summary_${r}` };
  revalidatePath('/admin/growth');
  return { ok: true, message: '' };
}
