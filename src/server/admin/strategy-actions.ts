'use server';

import { revalidatePath } from 'next/cache';
import { MONTH_RE, type PlanEdit } from '@/domain/growth/strategy';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import {
  approvePlan,
  generatePlan,
  liveStrategyDeps,
  prismaPlanStore,
  rejectPlan,
  saveMonthlyPlan,
  savePlanEdits,
} from '@/server/growth/strategy';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const fail = (code: string): SettingsState => ({ ok: false, errors: {}, code });
const PAGE = '/admin/growth/strategy';

export async function generatePlanAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const month = str(fd, 'month');
  if (!MONTH_RE.test(month)) return { ok: false, errors: { month: 'invalid' } };
  const budget = str(fd, 'budget').trim();
  const budgetHintRon = budget === '' ? 0 : Number(budget);
  if (!Number.isInteger(budgetHintRon) || budgetHintRon < 0)
    return { ok: false, errors: { budget: 'invalid' } };
  const r = await generatePlan(
    { month, offer: str(fd, 'offer'), budgetHintRon },
    await liveStrategyDeps(),
  );
  revalidatePath(PAGE);
  if (r.status === 'ok') return { ok: true };
  return fail(
    {
      not_connected: 'strategy_not_connected',
      budget: 'strategy_budget',
      failed: 'strategy_failed',
    }[r.status],
  );
}

export async function savePlanEditsAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const count = Number(str(fd, 'count'));
  const edits: PlanEdit[] = [];
  for (let i = 0; i < count && i < 20; i++)
    edits.push({
      include: fd.get(`include_${i}`) === 'on',
      name: str(fd, `name_${i}`),
      startAt: str(fd, `startAt_${i}`),
      endAt: str(fd, `endAt_${i}`),
      budgetRon: str(fd, `budget_${i}`),
    });
  const r = await savePlanEdits(
    { id: str(fd, 'id'), edits, budgetRon: str(fd, 'budget') },
    { store: prismaPlanStore },
  );
  revalidatePath(PAGE);
  if (r.ok) return { ok: true };
  if (r.code === 'invalid') return { ok: false, errors: r.errors };
  return fail(r.code === 'locked' ? 'strategy_locked' : 'strategy_not_found');
}

/** Approval creates the campaigns: the owner's decision (settings area), audited. */
export async function approvePlanAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const id = str(fd, 'id');
  const r = await approvePlan({ id, adminId: admin.id }, await liveStrategyDeps());
  revalidatePath(PAGE);
  revalidatePath('/admin/growth/campaigns');
  if (!r.ok) return fail(`strategy_${r.code}`);
  await writeAudit({
    adminUserId: admin.id,
    action: 'marketing_plan.approve',
    entityType: 'MarketingPlan',
    entityId: id,
    after: { campaigns: r.campaigns, contentIdeas: r.ideas },
  });
  return { ok: true };
}

export async function rejectPlanAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await rejectPlan(id, { store: prismaPlanStore });
  revalidatePath(PAGE);
  if (!r.ok) return fail('strategy_locked');
  await writeAudit({
    adminUserId: admin.id,
    action: 'marketing_plan.reject',
    entityType: 'MarketingPlan',
    entityId: id,
  });
  return { ok: true };
}

/** The automatic monthly plan costs AI money, so only the owner turns it on. */
export async function saveMonthlyPlanAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const on = fd.get('enabled') === 'on';
  await saveMonthlyPlan(on);
  await writeAudit({
    adminUserId: admin.id,
    action: 'marketing_plan.monthly',
    entityType: 'Setting',
    entityId: 'growth.strategy.monthly',
    after: { enabled: on },
  });
  revalidatePath(PAGE);
  return { ok: true };
}
