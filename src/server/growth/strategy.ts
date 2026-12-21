/**
 * The monthly strategy (S9.5): gathers aggregated shop figures, asks the model for a plan (Opus by default, the route
 * is configurable under AI settings), keeps it as a draft, lets the owner edit it and, on approval, breaks it down
 * into draft campaigns and content ideas. The model sees no personal data; nothing is sent or spent by approving.
 * Dependencies are injected so the whole chain runs in unit tests with in-memory stores and the mock AI.
 */
import {
  applyEdits,
  canMovePlan,
  monthEnd,
  monthStart,
  planIssues,
  planToCampaigns,
  planToContentIdeas,
  previousMonth,
  type CampaignSpec,
  type ContentIdea,
  type PlanEdit,
  type PlanStatus,
  type StrategyPlan,
} from '@/domain/growth/strategy';
import { addDays } from '@/domain/growth/calendar';
import { loadPromptContext, makeTask, type PromptContext } from '@/server/ai/prompt';
import { strategyPlanV1, type StrategyInput } from '@/server/ai/prompts/strategy-plan.v1';
import { liveDeps, runAi, type AiDeps } from '@/server/ai/runner';
import { prisma } from '@/server/db';
import { getLimitedStockThreshold } from '@/server/store-settings';
import { getSettings } from '@/server/settings';
import { loadCalendar } from './calendar';

export type PlanRow = {
  id: string;
  month: string;
  status: PlanStatus;
  inputs: StrategyInput;
  plan: StrategyPlan;
  issues: string[];
  aiJobId: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
};

export interface PlanStore {
  create(row: Pick<PlanRow, 'month' | 'inputs' | 'plan' | 'issues' | 'aiJobId'>): Promise<PlanRow>;
  get(id: string): Promise<PlanRow | null>;
  update(id: string, patch: Partial<Omit<PlanRow, 'id' | 'month'>>): Promise<void>;
}

export type StrategyDeps = {
  now(): Date;
  store: PlanStore;
  /** Aggregated figures for the month to plan. */
  inputs(month: string, offer: string, budgetHintRon: number): Promise<StrategyInput>;
  /** Creates the draft campaigns and content ideas of an approved plan in one go. */
  breakDown(
    planId: string,
    campaigns: CampaignSpec[],
    ideas: ContentIdea[],
    adminId: string,
  ): Promise<{ campaignIds: string[]; ideaCount: number }>;
  ai: AiDeps;
  promptContext(): Promise<PromptContext>;
};

export type GenerateResult =
  | { status: 'ok'; id: string; issues: string[] }
  | { status: 'not_connected' | 'budget' | 'failed' };

export async function generatePlan(
  a: { month: string; offer: string; budgetHintRon: number },
  deps: StrategyDeps,
): Promise<GenerateResult> {
  const inputs = await deps.inputs(a.month, a.offer.trim().slice(0, 500), a.budgetHintRon);
  const out = await runAi(makeTask(strategyPlanV1, await deps.promptContext()), inputs, {
    now: true,
    deps: deps.ai,
  });
  if (out.status === 'skipped')
    return { status: out.reason === 'not_connected' ? 'not_connected' : 'budget' };
  if (out.status !== 'done') return { status: 'failed' };
  const plan = out.output as StrategyPlan;
  const issues = planIssues(plan, a.month);
  const row = await deps.store.create({ month: a.month, inputs, plan, issues, aiJobId: out.jobId });
  return { status: 'ok', id: row.id, issues };
}

export type EditResult =
  | { ok: true; issues: string[] }
  | { ok: false; code: 'not_found' | 'locked' }
  | { ok: false; code: 'invalid'; errors: Record<string, string> };

/** The owner's edit of a draft: drop ideas, rename, move dates, change budgets. */
export async function savePlanEdits(
  a: { id: string; edits: PlanEdit[]; budgetRon: string },
  deps: Pick<StrategyDeps, 'store'>,
): Promise<EditResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (row.status !== 'draft') return { ok: false, code: 'locked' };
  const r = applyEdits(row.plan, a.edits, a.budgetRon);
  if (Object.keys(r.errors).length) return { ok: false, code: 'invalid', errors: r.errors };
  const issues = planIssues(r.plan, row.month);
  await deps.store.update(a.id, { plan: r.plan, issues });
  return { ok: true, issues };
}

export type ApproveResult =
  | { ok: true; campaigns: number; ideas: number }
  | { ok: false; code: 'not_found' | 'locked' | 'invalid' };

/** Approval breaks the plan down; the campaigns start as drafts and no content is written, sent or paid for. */
export async function approvePlan(
  a: { id: string; adminId: string },
  deps: StrategyDeps,
): Promise<ApproveResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (!canMovePlan(row.status, 'approved')) return { ok: false, code: 'locked' };
  if (planIssues(row.plan, row.month).length) return { ok: false, code: 'invalid' };
  // the status moves first: a second click cannot break the plan down twice
  await deps.store.update(a.id, {
    status: 'approved',
    approvedBy: a.adminId,
    approvedAt: deps.now(),
  });
  const r = await deps.breakDown(
    a.id,
    planToCampaigns(row.plan),
    planToContentIdeas(row.plan),
    a.adminId,
  );
  return { ok: true, campaigns: r.campaignIds.length, ideas: r.ideaCount };
}

export async function rejectPlan(
  id: string,
  deps: Pick<StrategyDeps, 'store'>,
): Promise<{ ok: boolean }> {
  const row = await deps.store.get(id);
  if (!row || !canMovePlan(row.status, 'rejected')) return { ok: false };
  await deps.store.update(id, { status: 'rejected' });
  return { ok: true };
}

// ---- live wiring ---------------------------------------------------------------------------------------------------

const rowOf = (r: {
  id: string;
  month: string;
  status: string;
  inputs: unknown;
  plan: unknown;
  issues: unknown;
  aiJobId: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
}): PlanRow => ({
  id: r.id,
  month: r.month,
  status: r.status as PlanStatus,
  inputs: r.inputs as StrategyInput,
  plan: r.plan as StrategyPlan,
  issues: Array.isArray(r.issues) ? (r.issues as string[]) : [],
  aiJobId: r.aiJobId,
  approvedBy: r.approvedBy,
  approvedAt: r.approvedAt,
});

export const prismaPlanStore: PlanStore = {
  async create(row) {
    return rowOf(
      await prisma.marketingPlan.create({
        data: {
          month: row.month,
          inputs: row.inputs as never,
          plan: row.plan as never,
          issues: row.issues,
          aiJobId: row.aiJobId,
        },
      }),
    );
  },
  async get(id) {
    const r = await prisma.marketingPlan.findUnique({ where: { id } });
    return r ? rowOf(r) : null;
  },
  async update(id, patch) {
    await prisma.marketingPlan.update({
      where: { id },
      data: {
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.plan !== undefined ? { plan: patch.plan as never } : {}),
        ...(patch.issues !== undefined ? { issues: patch.issues } : {}),
        ...(patch.approvedBy !== undefined ? { approvedBy: patch.approvedBy } : {}),
        ...(patch.approvedAt !== undefined ? { approvedAt: patch.approvedAt } : {}),
      },
    });
  },
};

const day = (s: string) => new Date(`${s}T00:00:00Z`);
const ron = (bani: number) => Math.round(bani / 100);
const COUNTED = ['CANCELLED', 'REFUNDED', 'AWAITING_PAYMENT', 'NEW'] as const;

/** Orders of a month that count as sales, aggregated: never a customer, an address or an e-mail. */
async function previousResults(month: string): Promise<StrategyInput['previous']> {
  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: day(monthStart(month)), lte: new Date(`${monthEnd(month)}T23:59:59.999Z`) },
      status: { notIn: [...COUNTED] },
    },
    select: { totalBani: true, channel: true, utmCampaign: true },
  });
  const revenueBani = orders.reduce((s, o) => s + o.totalBani, 0);
  const byChannel = new Map<string, { orders: number; bani: number }>();
  const byUtm = new Map<string, { orders: number; bani: number }>();
  for (const o of orders) {
    const c = byChannel.get(o.channel ?? 'direct') ?? { orders: 0, bani: 0 };
    byChannel.set(o.channel ?? 'direct', { orders: c.orders + 1, bani: c.bani + o.totalBani });
    if (o.utmCampaign) {
      const u = byUtm.get(o.utmCampaign) ?? { orders: 0, bani: 0 };
      byUtm.set(o.utmCampaign, { orders: u.orders + 1, bani: u.bani + o.totalBani });
    }
  }
  const camps = await prisma.campaign.findMany({
    where: {
      startAt: { lte: day(monthEnd(month)) },
      endAt: { gte: day(monthStart(month)) },
      status: { not: 'cancelled' },
    },
    select: { name: true, channels: true, utmCampaign: true, budgetBani: true },
  });
  return {
    month,
    orders: orders.length,
    revenueRon: ron(revenueBani),
    averageOrderRon: orders.length ? ron(revenueBani / orders.length) : 0,
    byChannel: [...byChannel].map(([channel, v]) => ({
      channel,
      orders: v.orders,
      revenueRon: ron(v.bani),
    })),
    campaigns: camps.map((c) => {
      const u = byUtm.get(c.utmCampaign);
      return {
        name: c.name,
        channels: c.channels,
        orders: u?.orders ?? 0,
        revenueRon: ron(u?.bani ?? 0),
        budgetRon: ron(c.budgetBani ?? 0),
      };
    }),
  };
}

async function liveInputs(
  month: string,
  offer: string,
  budgetHintRon: number,
): Promise<StrategyInput> {
  const products = await prisma.product.findMany({
    where: { status: 'ACTIVE' },
    select: { supplierStock: true, stockBuffer: true },
  });
  const threshold = await getLimitedStockThreshold();
  const available = products.map((p) => p.supplierStock - p.stockBuffer);
  const margin = Number((await getSettings(['pricing.marginPercent']))['pricing.marginPercent']);
  const events = await loadCalendar(addDays(monthStart(month), -7), addDays(monthEnd(month), 7));
  return {
    month,
    previous: await previousResults(previousMonth(month)),
    catalogue: {
      activeProducts: products.length,
      outOfStock: available.filter((n) => n <= 0).length,
      lowStock: available.filter((n) => n > 0 && n <= threshold).length,
      marginPercent: Number.isFinite(margin) ? margin : 45,
    },
    events: events.map((e) => ({ date: e.date, name: e.names.ro })),
    offer,
    budgetHintRon,
  };
}

async function liveBreakDown(
  planId: string,
  campaigns: CampaignSpec[],
  ideas: ContentIdea[],
  adminId: string,
): Promise<{ campaignIds: string[]; ideaCount: number }> {
  return prisma.$transaction(async (tx) => {
    const ids: string[] = [];
    for (const c of campaigns) {
      const row = await tx.campaign.create({
        data: {
          name: c.name,
          goal: c.goal,
          startAt: day(c.startAt),
          endAt: day(c.endAt),
          channels: c.channels,
          budgetBani: c.budgetBani,
          utmCampaign: c.utmCampaign,
          planId,
          createdBy: adminId,
        },
      });
      ids.push(row.id);
    }
    for (const i of ideas)
      await tx.contentDraft.create({
        data: {
          planId,
          campaignId: ids[i.campaignIndex] ?? null,
          channel: i.channel,
          title: i.title,
          plannedOn: day(i.plannedOn),
          status: 'idea',
          aiGenerated: false,
        },
      });
    return { campaignIds: ids, ideaCount: ideas.length };
  });
}

export async function liveStrategyDeps(): Promise<StrategyDeps> {
  return {
    now: () => new Date(),
    store: prismaPlanStore,
    inputs: liveInputs,
    breakDown: liveBreakDown,
    ai: await liveDeps(),
    promptContext: () => loadPromptContext(strategyPlanV1, 'hu', { learningsArea: 'strategy' }),
  };
}

// ---- the monthly automatic plan (off unless the owner switches it on) --------------------------------------------

const AUTO_KEY = 'growth.strategy.monthly';
export async function getMonthlyPlan(): Promise<boolean> {
  const row = await prisma.setting.findUnique({ where: { key: AUTO_KEY } });
  return row?.value === true;
}
export async function saveMonthlyPlan(on: boolean): Promise<void> {
  await prisma.setting.upsert({
    where: { key: AUTO_KEY },
    create: { key: AUTO_KEY, value: on },
    update: { value: on },
  });
}
