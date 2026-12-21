'use server';

import { revalidatePath } from 'next/cache';
import { parseAutopilotForm } from '@/domain/growth/recommendations';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { measureNow } from '@/server/growth/measurement';
import {
  applyApproved,
  approveAllLowRisk,
  approveRecommendation,
  getAutopilot,
  rejectRecommendation,
  revertRecommendation,
  saveAutopilot,
  type RecResult,
} from '@/server/growth/recommendations';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

/** Deciding is the owner's job (operators may look and write drafts, not approve; SPEC-GROWTH ch. 4). */
const decider = { area: 'settings' } as const;

function done(r: RecResult): SettingsState {
  revalidatePath('/admin/growth/recommendations');
  revalidatePath('/admin/growth');
  return r.ok ? { ok: true, message: '' } : { ok: false, errors: {}, code: `rec_${r.error}` };
}

export async function approveRecommendationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(decider);
  const text = fd.has('text') ? str(fd, 'text') : undefined;
  return done(await approveRecommendation(str(fd, 'id'), admin.id, { text }));
}

export async function rejectRecommendationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(decider);
  return done(await rejectRecommendation(str(fd, 'id'), admin.id, str(fd, 'reason')));
}

export async function revertRecommendationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(decider);
  return done(await revertRecommendation(str(fd, 'id'), admin.id));
}

export async function retryRecommendationAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(decider);
  return done(await applyApproved(str(fd, 'id'), admin.id));
}

export async function approveAllLowRiskAction(): Promise<SettingsState> {
  const admin = await requireAdmin(decider);
  const r = await approveAllLowRisk(admin.id);
  revalidatePath('/admin/growth/recommendations');
  revalidatePath('/admin/growth');
  return r.failed ? { ok: false, errors: {}, code: 'rec_bulk_partial' } : { ok: true, message: '' };
}

/** The autopilot levels: a level above an area's maximum is refused here, whatever the form sent. */
export async function saveAutopilotAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const form: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === 'string') form[k] = v;
  const parsed = parseAutopilotForm(form);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const before = await getAutopilot();
  await saveAutopilot(parsed.value);
  await writeAudit({
    adminUserId: admin.id,
    action: 'ai.autopilot',
    entityType: 'Setting',
    before,
    after: parsed.value,
  });
  revalidatePath('/admin/growth/ai');
  return { ok: true };
}

/** Measures an applied change now instead of on its day (it needs at least a week of data). */
export async function measureRecommendationAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin(decider);
  const r = await measureNow(str(fd, 'id'));
  revalidatePath('/admin/growth/recommendations');
  revalidatePath('/admin/growth');
  return r.measured ? { ok: true, message: '' } : { ok: false, errors: {}, code: 'rec_too_early' };
}
