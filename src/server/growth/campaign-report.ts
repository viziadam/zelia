import {
  buildReport,
  monthRange,
  reviewable,
  reviewFacts,
  type Report,
  type ReportAdCost,
  type ReportCampaign,
  type ReportOrder,
} from '@/domain/growth/campaign-report';
import { MAX_ACTIVE_LEARNINGS } from '@/server/ai/learning';
import { notesToRetire } from '@/domain/growth/measurement';
import { loadPromptContext, makeTask, type PromptContext } from '@/server/ai/prompt';
import { campaignReviewV1 } from '@/server/ai/prompts/campaign-review.v1';
import { liveDeps, runAi, type AiDeps } from '@/server/ai/runner';
import { prisma } from '@/server/db';

/** The learning area the monthly strategy reads (see `liveStrategyDeps`). */
export const REVIEW_AREA = 'strategy';
const REVIEW_KIND = 'campaign_review';

export type ReportDeps = {
  /** Orders created from `from` (inclusive) to `to` (exclusive), both `YYYY-MM-DD` in Bucharest time. */
  orders(from: string, to: string): Promise<ReportOrder[]>;
  /** Ad spend of the days `from`..`last` per platform campaign. */
  costs(from: string, last: string): Promise<ReportAdCost[]>;
  campaigns(): Promise<ReportCampaign[]>;
};

export async function loadReport(month: string, deps: ReportDeps): Promise<Report | null> {
  const range = monthRange(month);
  if (!range) return null;
  const [orders, costs, campaigns] = await Promise.all([
    deps.orders(range.from, range.to),
    deps.costs(range.from, range.last),
    deps.campaigns(),
  ]);
  return buildReport({ orders, costs, campaigns });
}

export type ReviewNote = { id: string; insight: string; createdAt: Date };
export interface ReviewStore {
  forMonth(month: string): Promise<ReviewNote | null>;
  /** Saves the lesson of the month (replacing an earlier one) and retires the oldest beyond the limit. */
  save(month: string, insight: string, evidence: Record<string, unknown>): Promise<void>;
}
export type ReviewDeps = {
  report: ReportDeps;
  store: ReviewStore;
  ai?: AiDeps;
  promptContext: () => Promise<PromptContext>;
};

export type ReviewResult =
  | { status: 'done'; insight: string }
  | { status: 'exists' | 'empty' | 'bad_month' | 'not_connected' | 'budget' | 'failed' };

/**
 * The monthly AI review: one lesson from the month's aggregated numbers, kept as a learning of the strategy area so
 * the next monthly plan sees it. A month already reviewed is left alone unless `force`.
 */
export async function reviewMonth(
  month: string,
  deps: ReviewDeps,
  opts: { force?: boolean } = {},
): Promise<ReviewResult> {
  const report = await loadReport(month, deps.report);
  if (!report) return { status: 'bad_month' };
  if (!opts.force && (await deps.store.forMonth(month))) return { status: 'exists' };
  if (!reviewable(report)) return { status: 'empty' };

  const facts = reviewFacts(month, report);
  const ctx = await deps.promptContext();
  const out = await runAi(makeTask(campaignReviewV1, ctx), { facts }, { now: true, deps: deps.ai });
  if (out.status === 'skipped')
    return { status: out.reason === 'not_connected' ? 'not_connected' : 'budget' };
  if (out.status !== 'done') return { status: 'failed' };
  const insight = out.output.insight.trim().slice(0, 300);
  await deps.store.save(month, insight, {
    kind: REVIEW_KIND,
    month,
    orders: facts.orders,
    revenueBani: facts.revenueBani,
    costBani: facts.costBani,
    roas: facts.roas,
  });
  return { status: 'done', insight };
}

// ---- live wiring ----------------------------------------------------------------------------------------------

/** Bucharest is UTC+2 or +3; a day boundary at 00:00 +03:00 / +02:00 is approximated by the offset of that date. */
function bucharestStart(day: string): Date {
  const probe = new Date(`${day}T12:00:00Z`);
  const offset = new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Bucharest',
    timeZoneName: 'shortOffset',
  })
    .formatToParts(probe)
    .find((p) => p.type === 'timeZoneName')?.value;
  const hours = Number(/GMT([+-]\d+)/.exec(offset ?? '')?.[1] ?? 2);
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - hours * 3_600_000);
}

export const liveReportDeps: ReportDeps = {
  async orders(from, to) {
    const rows = await prisma.order.findMany({
      where: {
        createdAt: { gte: bucharestStart(from), lt: bucharestStart(to) },
        utmCampaign: { not: null },
      },
      select: {
        utmCampaign: true,
        utmSource: true,
        utmMedium: true,
        channel: true,
        status: true,
        totalBani: true,
        refundedBani: true,
      },
    });
    return rows;
  },
  async costs(from, last) {
    const where = {
      source: 'ads',
      date: { gte: new Date(`${from}T00:00:00Z`), lte: new Date(`${last}T00:00:00Z`) },
    };
    const sums = await prisma.metricDaily.groupBy({
      by: ['dimsKey'],
      where: { ...where, metric: 'cost_bani' },
      _sum: { value: true },
    });
    const clicks = await prisma.metricDaily.groupBy({
      by: ['dimsKey'],
      where: { ...where, metric: 'clicks' },
      _sum: { value: true },
    });
    const conversions = await prisma.metricDaily.groupBy({
      by: ['dimsKey'],
      where: { ...where, metric: 'conversions' },
      _sum: { value: true },
    });
    const named = await prisma.metricDaily.findMany({
      where: { ...where, metric: 'cost_bani' },
      distinct: ['dimsKey'],
      orderBy: { date: 'desc' },
      select: { dimsKey: true, dims: true },
    });
    const nameOf = new Map(
      named.map((r) => [r.dimsKey, (r.dims as { name?: string } | null)?.name ?? '']),
    );
    const pick = (rows: typeof sums, key: string) =>
      Number(rows.find((r) => r.dimsKey === key)?._sum.value ?? 0);
    return sums.flatMap((r) => {
      const m = /^platform=(google_ads|meta)\|campaign=(.+)$/.exec(r.dimsKey);
      if (!m) return [];
      return [
        {
          platform: m[1] as 'google_ads' | 'meta',
          // a platform campaign whose name was never recorded cannot be mapped: it stays unassigned
          campaignName: nameOf.get(r.dimsKey) || `#${m[2]}`,
          costBani: Number(r._sum.value ?? 0),
          clicks: pick(clicks, r.dimsKey),
          conversions: pick(conversions, r.dimsKey),
        },
      ];
    });
  },
  async campaigns() {
    return prisma.campaign.findMany({
      where: { status: { not: 'cancelled' } },
      select: { id: true, name: true, utmCampaign: true, budgetBani: true },
    });
  },
};

export const prismaReviewStore: ReviewStore = {
  async forMonth(month) {
    const row = await prisma.learningNote.findFirst({
      where: {
        area: REVIEW_AREA,
        active: true,
        AND: [
          { evidence: { path: ['kind'], equals: REVIEW_KIND } },
          { evidence: { path: ['month'], equals: month } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true, insight: true, createdAt: true },
    });
    return row;
  },
  async save(month, insight, evidence) {
    const old = await prisma.learningNote.findMany({
      where: {
        area: REVIEW_AREA,
        active: true,
        AND: [
          { evidence: { path: ['kind'], equals: REVIEW_KIND } },
          { evidence: { path: ['month'], equals: month } },
        ],
      },
      select: { id: true },
    });
    if (old.length)
      await prisma.learningNote.updateMany({
        where: { id: { in: old.map((o) => o.id) } },
        data: { active: false },
      });
    await prisma.learningNote.create({
      data: { area: REVIEW_AREA, insight, evidence: evidence as object },
    });
    const active = await prisma.learningNote.findMany({
      where: { area: REVIEW_AREA, active: true },
      select: { id: true, createdAt: true },
    });
    const retire = notesToRetire(active, MAX_ACTIVE_LEARNINGS);
    if (retire.length)
      await prisma.learningNote.updateMany({
        where: { id: { in: retire } },
        data: { active: false },
      });
  },
};

export async function liveReviewDeps(): Promise<ReviewDeps> {
  return {
    report: liveReportDeps,
    store: prismaReviewStore,
    ai: await liveDeps(),
    promptContext: () => loadPromptContext(campaignReviewV1, 'hu', { learningsArea: REVIEW_AREA }),
  };
}
