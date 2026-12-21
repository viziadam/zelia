import {
  EMPTY_TOTALS,
  judge,
  learningFacts,
  measurementWindows,
  notesToRetire,
  pageGroupOf,
  sumTotals,
  worthALesson,
  type DayRange,
  type Judgement,
  type LearningFacts,
  type Totals,
} from '@/domain/growth/measurement';
import type { RecStatus } from '@/domain/growth/recommendations';
import type { Prisma, Recommendation } from '@/generated/prisma/client';
import { prisma } from '@/server/db';
import { MAX_ACTIVE_LEARNINGS } from '@/server/ai/learning';
import { learningNoteV1 } from '@/server/ai/prompts/learning-note.v1';
import { runAi, type AiDeps, type AiTaskDef } from '@/server/ai/runner';
import { writeAudit, type AuditInput } from '@/server/audit';
import { pathOfTarget, targetOfChange } from './publish';

type PageRow = { page: string; clicks: number; impressions: number; position: number };

/** What the measurement needs from the outside (so it runs without a database in the unit tests). */
export type MeasureDeps = {
  /** Applied recommendations whose measuring day has come. */
  due(now: Date, limit: number): Promise<Recommendation[]>;
  update(id: string, data: Prisma.RecommendationUpdateInput): Promise<unknown>;
  /** The page behind a recommendation (address, kind, language), or null when the change has no page. */
  pageOf(rec: Recommendation): Promise<{
    path: string;
    kind: LearningFacts['pageKind'];
    locale: string;
  } | null>;
  /** Search Console totals per page in the window. */
  pageTotals(range: DayRange): Promise<PageRow[]>;
  /** Turns a clear result into a lesson (Haiku); false when nothing was written. */
  learn(rec: Recommendation, facts: LearningFacts, judgement: Judgement): Promise<boolean>;
  audit(entry: AuditInput): Promise<void>;
};

export type MeasureResult = { measured: number; skipped: number; learned: number };

/** The JSON stored in `Recommendation.outcome` (the admin and the weekly report read it). */
export type StoredOutcome = Judgement & {
  measuredAt: string;
  window: { before: DayRange; after: DayRange };
  path: string | null;
  learned: boolean;
};

function groupTotals(rows: PageRow[], path: string): Totals {
  const group = pageGroupOf(path);
  return sumTotals(rows.filter((r) => r.page !== path && pageGroupOf(r.page) === group));
}

/**
 * Measures every applied change whose day has come: the clicks, click-through rate and position of its page in
 * the days after it against the same number of days before, corrected for the season with the comparable pages.
 * The result is stored, the status becomes `measured`, and a clear result becomes a lesson for the prompts.
 */
export async function measureDue(
  now = new Date(),
  deps: MeasureDeps = liveMeasureDeps(),
  limit = 50,
): Promise<MeasureResult> {
  const result: MeasureResult = { measured: 0, skipped: 0, learned: 0 };
  for (const rec of await deps.due(now, limit)) {
    if (!rec.appliedAt) continue;
    const windows = measurementWindows(rec.appliedAt, now);
    if (!windows) {
      result.skipped++;
      continue;
    }
    const page = await deps.pageOf(rec);
    let judgement: Judgement;
    if (!page) {
      judgement = {
        ...judge({ days: windows.days, before: EMPTY_TOTALS, after: EMPTY_TOTALS }),
        reason: 'no_page',
      };
    } else {
      const [before, after] = await Promise.all([
        deps.pageTotals(windows.before),
        deps.pageTotals(windows.after),
      ]);
      const mine = (rows: PageRow[]) => sumTotals(rows.filter((r) => r.page === page.path));
      judgement = judge({
        days: windows.days,
        before: mine(before),
        after: mine(after),
        groupBefore: groupTotals(before, page.path),
        groupAfter: groupTotals(after, page.path),
      });
    }
    let learned = false;
    if (page && worthALesson(judgement)) {
      const facts = learningFacts(judgement, {
        type: rec.type,
        locale: page.locale,
        pageKind: page.kind,
      });
      try {
        learned = await deps.learn(rec, facts, judgement);
      } catch {
        // A missing or failing AI must not keep a measured result from being saved.
      }
    }
    const outcome: StoredOutcome = {
      ...judgement,
      measuredAt: now.toISOString(),
      window: { before: windows.before, after: windows.after },
      path: page?.path ?? null,
      learned,
    };
    await deps.update(rec.id, {
      status: 'measured' satisfies RecStatus,
      outcome: outcome as unknown as Prisma.InputJsonValue,
    });
    await deps.audit({
      adminUserId: null,
      action: 'recommendation.measure',
      entityType: 'Recommendation',
      entityId: rec.id,
      after: { result: judgement.result, reason: judgement.reason ?? null },
    });
    result.measured++;
    if (learned) result.learned++;
  }
  return result;
}

// ---- the real dependencies ----------------------------------------------------------------------------------

async function writeLesson(
  rec: Recommendation,
  facts: LearningFacts,
  judgement: Judgement,
  aiDeps?: AiDeps,
): Promise<boolean> {
  const task: AiTaskDef<{ facts: LearningFacts }, { insight: string }> = {
    kind: learningNoteV1.kind,
    promptVersion: learningNoteV1.version,
    prefix: () => [learningNoteV1.system],
    user: learningNoteV1.user,
    schema: learningNoteV1.outputSchema,
    mockOutput: learningNoteV1.mockOutput,
  };
  const out = await runAi(task, { facts }, { now: true, deps: aiDeps });
  if (out.status !== 'done') return false;
  await prisma.learningNote.create({
    data: {
      area: rec.area,
      insight: out.output.insight.trim().slice(0, 300),
      evidence: {
        recommendationId: rec.id,
        type: rec.type,
        result: judgement.result,
        days: judgement.days,
        clicksChangePercent: judgement.clicksChangePercent,
        positionChange: judgement.positionChange,
      },
    },
  });
  const active = await prisma.learningNote.findMany({
    where: { area: rec.area, active: true },
    select: { id: true, createdAt: true },
  });
  const retire = notesToRetire(active, MAX_ACTIVE_LEARNINGS);
  if (retire.length)
    await prisma.learningNote.updateMany({
      where: { id: { in: retire } },
      data: { active: false },
    });
  return true;
}

export function liveMeasureDeps(aiDeps?: AiDeps): MeasureDeps {
  return {
    due: (now, limit) =>
      prisma.recommendation.findMany({
        where: { status: 'applied', measureAt: { lte: now } },
        orderBy: { measureAt: 'asc' },
        take: limit,
      }),
    update: (id, data) => prisma.recommendation.update({ where: { id }, data }),
    async pageOf(rec) {
      const target = await targetOfChange(rec.type, rec.applied, rec.proposed);
      if (!target) return null;
      const path = await pathOfTarget(target);
      return path ? { path, kind: target.kind, locale: target.locale } : null;
    },
    async pageTotals(range) {
      return prisma.$queryRaw<PageRow[]>`
        SELECT page,
               SUM(clicks)::int AS clicks,
               SUM(impressions)::int AS impressions,
               CASE WHEN SUM(impressions) > 0
                    THEN ROUND(SUM(position::numeric * impressions) / SUM(impressions))::int
                    ELSE 0 END AS position
          FROM "SearchQueryDaily"
         WHERE date >= ${range.from}::date AND date <= ${range.to}::date
         GROUP BY page`;
    },
    learn: (rec, facts, judgement) => writeLesson(rec, facts, judgement, aiDeps),
    audit: writeAudit,
  };
}

/**
 * Measures one applied change now instead of on its day (the admin button): the windows are as long as the
 * days that have passed, and a change younger than a week is left for later.
 */
export async function measureNow(id: string, now = new Date()): Promise<MeasureResult> {
  const rec = await prisma.recommendation.findUnique({ where: { id } });
  if (!rec || rec.status !== 'applied') return { measured: 0, skipped: 1, learned: 0 };
  const deps = liveMeasureDeps();
  return measureDue(now, { ...deps, due: async () => [rec] }, 1);
}
