import {
  RECOMMENDATION_TYPES,
  autoAction,
  canDo,
  isRecType,
  measureAtFor,
  parseAutopilot,
  type AutopilotSettings,
  type RecStatus,
  type RecType,
} from '@/domain/growth/recommendations';
import type { Prisma, Recommendation } from '@/generated/prisma/client';
import { writeAudit, type AuditInput } from '@/server/audit';
import { prisma } from '@/server/db';
import { publishChange } from './publish';
import {
  ApplyError,
  applierFor as liveApplierFor,
  targetOf,
  type Applier,
} from './recommendation-appliers';

const AUTOPILOT_KEY = 'ai.autopilot';
export const AUTOPILOT_ACTOR = 'autopilot';

export async function getAutopilot(): Promise<AutopilotSettings> {
  const row = await prisma.setting.findUnique({ where: { key: AUTOPILOT_KEY } });
  return parseAutopilot(row?.value);
}

export async function saveAutopilot(value: AutopilotSettings): Promise<void> {
  const v = value as unknown as Prisma.InputJsonValue;
  await prisma.setting.upsert({
    where: { key: AUTOPILOT_KEY },
    create: { key: AUTOPILOT_KEY, value: v },
    update: { value: v },
  });
}

// ---- what the flow needs from the outside (so it can be tested without a database) -------------------------

export type RecRow = Recommendation;
type JsonField = 'evidence' | 'proposed' | 'before' | 'applied' | 'outcome';
export type RecData = Partial<Omit<RecRow, 'id' | 'createdAt' | JsonField>> &
  Partial<Record<JsonField, Prisma.InputJsonValue>>;
export type RecStore = {
  find(id: string): Promise<RecRow | null>;
  create(
    data: RecData &
      Pick<RecRow, 'area' | 'type' | 'risk' | 'title'> & { proposed: Prisma.InputJsonValue },
  ): Promise<RecRow>;
  update(id: string, data: RecData): Promise<RecRow>;
  /** Open, low-risk recommendations for the bulk approve. */
  openLowRisk(limit: number): Promise<RecRow[]>;
};
export type RecDeps = {
  store: RecStore;
  applierFor: (type: string) => Applier | null;
  autopilot: () => Promise<AutopilotSettings>;
  audit: (entry: AuditInput) => Promise<void>;
  /** Makes an applied change visible (lastmod, cache, search engines); best effort, never fails the apply. */
  afterApply?: (rec: RecRow) => Promise<void>;
};

const prismaStore: RecStore = {
  find: (id) => prisma.recommendation.findUnique({ where: { id } }),
  create: (data) =>
    prisma.recommendation.create({ data: data as Prisma.RecommendationCreateInput }),
  update: (id, data) =>
    prisma.recommendation.update({ where: { id }, data: data as Prisma.RecommendationUpdateInput }),
  openLowRisk: (limit) =>
    prisma.recommendation.findMany({
      where: { status: 'new', risk: 'low' },
      orderBy: { createdAt: 'asc' },
      take: limit,
    }),
};

export const liveRecDeps: RecDeps = {
  store: prismaStore,
  applierFor: liveApplierFor,
  autopilot: getAutopilot,
  audit: writeAudit,
  afterApply: (rec) => publishChange(rec),
};

export type NewRecommendation = {
  type: RecType;
  title: string;
  rationale?: string;
  evidence?: Prisma.InputJsonValue;
  proposed: Prisma.InputJsonValue;
  expectedImpact?: string;
  source?: 'rule' | 'ai';
  aiJobId?: string;
};

export type RecError =
  | 'not_found'
  | 'not_allowed'
  | 'reason_required'
  | 'no_applier'
  | 'invalid'
  | 'target_missing'
  | 'exists'
  | 'changed_since'
  | 'missing';
export type RecResult = { ok: true; rec: RecRow } | { ok: false; error: RecError };

/**
 * Adds a recommendation to the inbox. Area and risk come from the type registry, never from the caller. When
 * the autopilot level of its area says `auto_apply` (level 3, low-risk types only) it is applied at once, with
 * the actor `autopilot`, and stays undoable. Level 0 switches the area off: nothing is created (null).
 */
export async function createRecommendation(
  input: NewRecommendation,
  now = new Date(),
  deps: RecDeps = liveRecDeps,
): Promise<RecRow | null> {
  const def = RECOMMENDATION_TYPES[input.type];
  const action = autoAction(await deps.autopilot(), input.type);
  if (action === 'off') return null;
  const rec = await deps.store.create({
    area: def.area,
    type: input.type,
    risk: def.risk,
    title: input.title,
    rationale: input.rationale ?? '',
    evidence: input.evidence ?? {},
    proposed: input.proposed,
    expectedImpact: input.expectedImpact ?? '',
    source: input.source ?? 'rule',
    aiJobId: input.aiJobId ?? null,
  });
  if (action === 'auto_apply' && deps.applierFor(input.type)) {
    const r = await decide(rec.id, AUTOPILOT_ACTOR, now, deps);
    if (r.ok) return r.rec;
  }
  return rec;
}

async function apply(rec: RecRow, actor: string, now: Date, deps: RecDeps): Promise<RecResult> {
  const applier = deps.applierFor(rec.type);
  if (!applier) return { ok: false, error: 'no_applier' };
  if (!canDo(rec.status as RecStatus, 'apply')) return { ok: false, error: 'not_allowed' };
  let result;
  try {
    result = await applier.apply(rec.proposed);
  } catch (e) {
    if (e instanceof ApplyError) return { ok: false, error: e.code };
    throw e;
  }
  const target = targetOf(rec.type, rec.proposed);
  const applied = { ...(result.applied as Record<string, unknown>), ...(target ? { target } : {}) };
  const updated = await deps.store.update(rec.id, {
    status: 'applied',
    before: result.before,
    applied: applied as Prisma.InputJsonValue,
    appliedAt: now,
    measureAt: measureAtFor(now),
  });
  await deps.audit({
    adminUserId: actor === AUTOPILOT_ACTOR ? null : actor,
    action: actor === AUTOPILOT_ACTOR ? 'recommendation.auto_apply' : 'recommendation.apply',
    entityType: 'Recommendation',
    entityId: rec.id,
    before: result.before,
    after: applied,
  });
  try {
    await deps.afterApply?.(updated);
  } catch {
    // The change is saved; making it visible is best effort.
  }
  return { ok: true, rec: updated };
}

/** Approve and, when the type has an applier, apply it. Types without one stay `approved` for their own flow. */
async function decide(id: string, actor: string, now: Date, deps: RecDeps): Promise<RecResult> {
  const rec = await deps.store.find(id);
  if (!rec) return { ok: false, error: 'not_found' };
  if (!canDo(rec.status as RecStatus, 'approve')) return { ok: false, error: 'not_allowed' };
  const approved = await deps.store.update(id, {
    status: 'approved',
    decidedBy: actor,
    decidedAt: now,
  });
  if (actor !== AUTOPILOT_ACTOR)
    await deps.audit({
      adminUserId: actor,
      action: 'recommendation.approve',
      entityType: 'Recommendation',
      entityId: id,
    });
  if (!deps.applierFor(approved.type)) return { ok: true, rec: approved };
  // A failed apply leaves the row `approved` with the error returned: the owner can retry or reject it.
  return apply(approved, actor, now, deps);
}

export async function approveRecommendation(
  id: string,
  adminId: string,
  opts: { text?: string } = {},
  now = new Date(),
  deps: RecDeps = liveRecDeps,
): Promise<RecResult> {
  const rec = await deps.store.find(id);
  if (!rec) return { ok: false, error: 'not_found' };
  if (!canDo(rec.status as RecStatus, 'approve')) return { ok: false, error: 'not_allowed' };
  if (opts.text !== undefined) {
    const applier = deps.applierFor(rec.type);
    const text = opts.text.trim();
    if (!applier?.editable || !text || text.length > 2000) return { ok: false, error: 'invalid' };
    const proposed = { ...(rec.proposed as Record<string, unknown>), text };
    await deps.store.update(id, { proposed: proposed as Prisma.InputJsonValue });
  }
  return decide(id, adminId, now, deps);
}

export async function rejectRecommendation(
  id: string,
  adminId: string,
  reason: string,
  now = new Date(),
  deps: RecDeps = liveRecDeps,
): Promise<RecResult> {
  const trimmed = reason.trim();
  if (!trimmed) return { ok: false, error: 'reason_required' };
  const rec = await deps.store.find(id);
  if (!rec) return { ok: false, error: 'not_found' };
  if (!canDo(rec.status as RecStatus, 'reject')) return { ok: false, error: 'not_allowed' };
  const updated = await deps.store.update(id, {
    status: 'rejected',
    rejectReason: trimmed.slice(0, 500),
    decidedBy: adminId,
    decidedAt: now,
  });
  await deps.audit({
    adminUserId: adminId,
    action: 'recommendation.reject',
    entityType: 'Recommendation',
    entityId: id,
    after: { reason: trimmed.slice(0, 500) },
  });
  return { ok: true, rec: updated };
}

/** One-click undo: puts the saved `before` back, unless the live value was changed by someone since. */
export async function revertRecommendation(
  id: string,
  adminId: string,
  deps: RecDeps = liveRecDeps,
): Promise<RecResult> {
  const rec = await deps.store.find(id);
  if (!rec) return { ok: false, error: 'not_found' };
  if (!canDo(rec.status as RecStatus, 'revert')) return { ok: false, error: 'not_allowed' };
  const applier = deps.applierFor(rec.type);
  if (!applier) return { ok: false, error: 'no_applier' };
  const result = await applier.revert(rec.before, rec.applied);
  if (result !== 'ok') return { ok: false, error: result };
  const updated = await deps.store.update(id, { status: 'reverted', measureAt: null });
  await deps.audit({
    adminUserId: adminId,
    action: 'recommendation.revert',
    entityType: 'Recommendation',
    entityId: id,
    before: rec.applied,
    after: rec.before,
  });
  return { ok: true, rec: updated };
}

/** Retries the apply of a recommendation that was approved but could not be applied (e.g. the target was missing). */
export async function applyApproved(
  id: string,
  adminId: string,
  now = new Date(),
  deps: RecDeps = liveRecDeps,
): Promise<RecResult> {
  const rec = await deps.store.find(id);
  if (!rec) return { ok: false, error: 'not_found' };
  return apply(rec, adminId, now, deps);
}

/** Approves every open low-risk recommendation that can be applied (the inbox's bulk button). */
export async function approveAllLowRisk(
  adminId: string,
  now = new Date(),
  deps: RecDeps = liveRecDeps,
): Promise<{ approved: number; failed: number }> {
  const rows = await deps.store.openLowRisk(200);
  let approved = 0;
  let failed = 0;
  for (const r of rows) {
    if (!isRecType(r.type) || !deps.applierFor(r.type)) continue;
    const res = await decide(r.id, adminId, now, deps);
    if (res.ok) approved++;
    else failed++;
  }
  return { approved, failed };
}

/** Suggestions nobody decided on for 30 days expire. */
export async function expireStale(now = new Date()): Promise<number> {
  const res = await prisma.recommendation.updateMany({
    where: { status: 'new', createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } },
    data: { status: 'expired' },
  });
  return res.count;
}

export type RecFilter = {
  status?: RecStatus;
  area?: string;
  risk?: 'low' | 'medium' | 'high';
  view?: 'inbox' | 'results';
};

export async function listRecommendations(f: RecFilter, take = 100): Promise<RecRow[]> {
  const results = f.view === 'results';
  return prisma.recommendation.findMany({
    where: {
      ...(results
        ? { status: { in: ['applied', 'measured', 'reverted'] as RecStatus[] } }
        : f.status
          ? { status: f.status }
          : { status: { in: ['new', 'approved'] as RecStatus[] } }),
      ...(f.area ? { area: f.area } : {}),
      ...(f.risk ? { risk: f.risk } : {}),
    },
    orderBy: results ? { appliedAt: 'desc' } : { createdAt: 'desc' },
    take,
  });
}

export async function recommendationCounts(now = new Date()): Promise<{
  pending: number;
  autoApplied7d: number;
}> {
  const [pending, autoApplied7d] = await Promise.all([
    prisma.recommendation.count({ where: { status: { in: ['new', 'approved'] } } }),
    prisma.recommendation.count({
      where: {
        status: 'applied',
        decidedBy: AUTOPILOT_ACTOR,
        appliedAt: { gte: new Date(now.getTime() - 7 * 86_400_000) },
      },
    }),
  ]);
  return { pending, autoApplied7d };
}
