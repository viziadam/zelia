import { describe, expect, it, vi } from 'vitest';
import type { LearningFacts } from '@/domain/growth/measurement';
import type { Recommendation } from '@/generated/prisma/client';
import { measureDue, type MeasureDeps, type StoredOutcome } from './measurement';

const NOW = new Date('2026-12-30T08:00:00Z');
const APPLIED = new Date('2026-12-01T08:00:00Z');

const rec = (over: Partial<Recommendation> = {}): Recommendation =>
  ({
    id: 'r1',
    area: 'seo',
    type: 'meta_rewrite',
    status: 'applied',
    risk: 'medium',
    title: 't',
    rationale: '',
    evidence: {},
    proposed: {},
    before: null,
    applied: null,
    expectedImpact: '',
    source: 'ai',
    aiJobId: null,
    createdAt: new Date('2026-11-20T08:00:00Z'),
    decidedBy: 'a',
    decidedAt: APPLIED,
    appliedAt: APPLIED,
    measureAt: new Date('2026-12-29T08:00:00Z'),
    outcome: null,
    rejectReason: null,
    ...over,
  }) as Recommendation;

type Row = { page: string; clicks: number; impressions: number; position: number };
const BEFORE_FROM = '2026-11-03';

function setup(opts: {
  recs?: Recommendation[];
  page?: { path: string; kind: 'product'; locale: string } | null;
  before?: Row[];
  after?: Row[];
  learn?: MeasureDeps['learn'];
}) {
  const updates: { id: string; data: Record<string, unknown> }[] = [];
  const audits: unknown[] = [];
  const deps: MeasureDeps = {
    due: async () => opts.recs ?? [rec()],
    update: async (id, data) => {
      updates.push({ id, data: data as Record<string, unknown> });
    },
    pageOf: async () =>
      opts.page === undefined ? { path: '/p/a', kind: 'product', locale: 'ro' } : opts.page,
    pageTotals: async (range) =>
      range.from === BEFORE_FROM ? (opts.before ?? []) : (opts.after ?? []),
    learn: opts.learn ?? (async () => false),
    audit: async (e) => {
      audits.push(e);
    },
  };
  return { deps, updates, audits };
}

const outcomeOf = (u: { data: Record<string, unknown> }) => u.data.outcome as StoredOutcome;

describe('measureDue', () => {
  it('measures the page against the comparable pages and stores the result', async () => {
    const { deps, updates, audits } = setup({
      before: [
        { page: '/p/a', clicks: 50, impressions: 2000, position: 800 },
        { page: '/p/b', clicks: 500, impressions: 9000, position: 800 },
      ],
      after: [
        { page: '/p/a', clicks: 80, impressions: 2100, position: 700 },
        { page: '/p/b', clicks: 500, impressions: 9000, position: 800 },
        // another language is not part of the group
        { page: '/hu/p/a', clicks: 900, impressions: 9000, position: 800 },
      ],
    });
    const res = await measureDue(NOW, deps);
    expect(res).toEqual({ measured: 1, skipped: 0, learned: 0 });
    expect(updates).toHaveLength(1);
    expect(updates[0]!.data.status).toBe('measured');
    const o = outcomeOf(updates[0]!);
    expect(o.result).toBe('improved');
    expect(o.clicksChangePercent).toBe(60);
    expect(o.path).toBe('/p/a');
    expect(o.window.after).toEqual({ from: '2026-12-02', to: '2026-12-29' });
    expect(audits).toHaveLength(1);
  });

  it('suggests the undo when the page did worse than the comparable pages', async () => {
    const { deps, updates } = setup({
      before: [
        { page: '/p/a', clicks: 50, impressions: 2000, position: 800 },
        { page: '/p/b', clicks: 500, impressions: 9000, position: 800 },
      ],
      after: [
        { page: '/p/a', clicks: 20, impressions: 2000, position: 900 },
        { page: '/p/b', clicks: 500, impressions: 9000, position: 800 },
      ],
    });
    await measureDue(NOW, deps);
    const o = outcomeOf(updates[0]!);
    expect(o.result).toBe('worsened');
    expect(o.revertSuggested).toBe(true);
  });

  it('writes a lesson only for a clear result, and keeps the measurement when the lesson fails', async () => {
    const learn = vi.fn(async (_r: Recommendation, _f: LearningFacts) => true);
    const clear = setup({
      learn,
      before: [{ page: '/p/a', clicks: 20, impressions: 1000, position: 800 }],
      after: [{ page: '/p/a', clicks: 40, impressions: 1000, position: 800 }],
    });
    expect(await measureDue(NOW, clear.deps)).toMatchObject({ measured: 1, learned: 1 });
    expect(learn.mock.calls[0]![1]).toMatchObject({
      type: 'meta_rewrite',
      result: 'improved',
      locale: 'ro',
      pageKind: 'product',
    });
    expect(outcomeOf(clear.updates[0]!).learned).toBe(true);

    learn.mockClear();
    const flat = setup({
      learn,
      before: [{ page: '/p/a', clicks: 20, impressions: 1000, position: 800 }],
      after: [{ page: '/p/a', clicks: 20, impressions: 1000, position: 800 }],
    });
    expect(await measureDue(NOW, flat.deps)).toMatchObject({ measured: 1, learned: 0 });
    expect(learn).not.toHaveBeenCalled();

    const failing = setup({
      learn: async () => {
        throw new Error('budget');
      },
      before: [{ page: '/p/a', clicks: 20, impressions: 1000, position: 800 }],
      after: [{ page: '/p/a', clicks: 40, impressions: 1000, position: 800 }],
    });
    expect(await measureDue(NOW, failing.deps)).toMatchObject({ measured: 1, learned: 0 });
    expect(failing.updates[0]!.data.status).toBe('measured');
  });

  it('marks a change without a page as measured with a reason, and learns nothing', async () => {
    const learn = vi.fn(async () => true);
    const { deps, updates } = setup({ page: null, learn });
    await measureDue(NOW, deps);
    expect(outcomeOf(updates[0]!)).toMatchObject({
      result: 'neutral',
      reason: 'no_page',
      path: null,
    });
    expect(learn).not.toHaveBeenCalled();
  });

  it('leaves a change younger than a week for later', async () => {
    const { deps, updates } = setup({
      recs: [rec({ appliedAt: new Date('2026-12-27T08:00:00Z') })],
    });
    expect(await measureDue(NOW, deps)).toEqual({ measured: 0, skipped: 1, learned: 0 });
    expect(updates).toHaveLength(0);
  });
});
