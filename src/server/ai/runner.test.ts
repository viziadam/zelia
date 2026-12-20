import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  DEFAULT_BATCH_DISCOUNT_PERCENT,
  DEFAULT_PRICES,
  MODEL_SONNET,
  costMicroUsd,
} from '@/domain/growth/ai-cost';
import type { AiSettings } from './config';
import { createMockProvider } from './mock';
import { AiProviderError, type AiProvider } from './provider';
import { collectBatches, runAi, runAiMany, type AiDeps, type AiTaskDef } from './runner';
import type { AiJobRow, AiJobStore, NewAiJob } from './store';

function memoryStore(): AiJobStore & { rows: AiJobRow[] } {
  const rows: AiJobRow[] = [];
  let n = 0;
  return {
    rows,
    async findReusable(kind, promptVersion, inputHash) {
      return (
        [...rows]
          .reverse()
          .find(
            (r) =>
              r.kind === kind &&
              r.promptVersion === promptVersion &&
              r.inputHash === inputHash &&
              r.status !== 'FAILED',
          ) ?? null
      );
    },
    async create(job: NewAiJob) {
      const row: AiJobRow = {
        id: `job_${++n}`,
        batchId: null,
        status: 'PENDING',
        tokensIn: 0,
        tokensOut: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        costMicroUsd: 0,
        output: null,
        error: null,
        createdAt: new Date('2026-12-10T10:00:00Z'),
        finishedAt: null,
        ...job,
      };
      rows.push(row);
      return row;
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
    async pendingBatches() {
      const g = new Map<string, AiJobRow[]>();
      for (const r of rows)
        if (r.status === 'PENDING' && r.mode === 'BATCH' && r.batchId)
          g.set(r.batchId, [...(g.get(r.batchId) ?? []), r]);
      return [...g].map(([batchId, jobs]) => ({ batchId, jobs }));
    },
    async pendingOlderThan(before, mode) {
      return rows.filter((r) => r.status === 'PENDING' && r.mode === mode && r.createdAt < before);
    },
    async spent() {
      return {
        cost: rows.reduce((a, r) => a + r.costMicroUsd, 0),
        reserved: rows
          .filter((r) => r.status === 'PENDING')
          .reduce((a, r) => a + r.reservedMicroUsd, 0),
      };
    },
  };
}

const settings = (patch: Partial<AiSettings> = {}): AiSettings => ({
  budgetMicro: 20_000_000,
  batchDiscountPercent: DEFAULT_BATCH_DISCOUNT_PERCENT,
  routes: {},
  prices: DEFAULT_PRICES,
  ...patch,
});
const NOW = new Date('2026-12-10T10:00:00Z');
const deps = (
  provider: AiProvider | null,
  patch: Partial<AiSettings> = {},
  store = memoryStore(),
): AiDeps & { store: ReturnType<typeof memoryStore> } => ({
  store,
  provider,
  settings: settings(patch),
  now: () => NOW,
});

const schema = z.object({ title: z.string() });
const task: AiTaskDef<{ sku: string }, z.infer<typeof schema>> = {
  kind: 'meta',
  promptVersion: 1,
  prefix: () => ['SYSTEM '.repeat(600), 'VOICE '.repeat(200)],
  user: (i) => `product ${i.sku}`,
  schema,
  mockOutput: (i) => ({ title: `Title ${i.sku}` }),
};

describe('without a provider', () => {
  it('does nothing and says so ("nincs bekötve")', async () => {
    const d = deps(null);
    expect(await runAi(task, { sku: 'A' }, { now: true, deps: d })).toEqual({
      status: 'skipped',
      reason: 'not_connected',
    });
    expect(d.store.rows).toHaveLength(0);
  });
});

describe('sync run', () => {
  it('books the cost from the usage, with cache write on the first and cache read on the next call', async () => {
    const provider = createMockProvider();
    const d = deps(provider);
    const a = await runAi(task, { sku: 'A' }, { now: true, deps: d });
    const b = await runAi(task, { sku: 'B' }, { now: true, deps: d });
    expect(a).toMatchObject({ status: 'done', output: { title: 'Title A' }, reused: false });
    expect(b).toMatchObject({ status: 'done', output: { title: 'Title B' } });
    const [ja, jb] = d.store.rows;
    expect(ja).toMatchObject({
      kind: 'meta',
      model: MODEL_SONNET,
      effort: 'medium',
      mode: 'SYNC',
      status: 'SUCCEEDED',
    });
    expect(ja!.cacheWriteTokens).toBeGreaterThan(0);
    expect(ja!.cacheReadTokens).toBe(0);
    expect(jb!.cacheReadTokens).toBe(ja!.cacheWriteTokens);
    expect(jb!.cacheWriteTokens).toBe(0);
    for (const j of [ja!, jb!])
      expect(j.costMicroUsd).toBe(
        costMicroUsd(
          {
            inputTokens: j.tokensIn,
            outputTokens: j.tokensOut,
            cacheReadTokens: j.cacheReadTokens,
            cacheWriteTokens: j.cacheWriteTokens,
          },
          DEFAULT_PRICES[MODEL_SONNET]!,
          'sync',
        ),
      );
    expect(jb!.costMicroUsd).toBeLessThan(ja!.costMicroUsd);
    expect(ja!.reservedMicroUsd).toBe(0);
  });

  it('never pays twice for the same prompt', async () => {
    const provider = createMockProvider();
    const d = deps(provider);
    await runAi(task, { sku: 'A' }, { now: true, deps: d });
    const again = await runAi(task, { sku: 'A' }, { now: true, deps: d });
    expect(again).toMatchObject({ status: 'done', reused: true, output: { title: 'Title A' } });
    expect(provider.calls).toHaveLength(1);
    expect(d.store.rows).toHaveLength(1);
  });

  it('a new prompt version is a new job', async () => {
    const provider = createMockProvider();
    const d = deps(provider);
    await runAi(task, { sku: 'A' }, { now: true, deps: d });
    await runAi({ ...task, promptVersion: 2 }, { sku: 'A' }, { now: true, deps: d });
    expect(provider.calls).toHaveLength(2);
  });

  it('keeps the cached prefix byte-identical between requests', async () => {
    const provider = createMockProvider();
    const d = deps(provider);
    await runAiMany(task, [{ sku: 'A' }, { sku: 'B' }], { now: true, deps: d });
    expect(provider.calls[0]!.prefix).toEqual(provider.calls[1]!.prefix);
    expect(provider.calls[0]!.user).not.toBe(provider.calls[1]!.user);
  });

  it('a truncated answer is a failure but its tokens are still billed', async () => {
    const provider: AiProvider = {
      ...createMockProvider(),
      async complete() {
        throw new AiProviderError('truncated', 'max_tokens', {
          inputTokens: 1000,
          outputTokens: 6000,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        });
      },
    };
    const d = deps(provider);
    const r = await runAi(task, { sku: 'A' }, { now: true, deps: d });
    expect(r).toMatchObject({ status: 'failed', error: 'truncated' });
    expect(d.store.rows[0]).toMatchObject({
      status: 'FAILED',
      costMicroUsd: 2000 + 60_000,
      reservedMicroUsd: 0,
    });
  });
});

describe('budget', () => {
  it('stops every job once the month is used up', async () => {
    const provider = createMockProvider();
    const d = deps(provider, { budgetMicro: 1000 });
    d.store.rows.push({
      ...(await d.store.create({
        kind: 'meta',
        model: MODEL_SONNET,
        effort: 'medium',
        mode: 'SYNC',
        promptVersion: 1,
        inputHash: 'x',
        reservedMicroUsd: 0,
      })),
      status: 'SUCCEEDED',
      costMicroUsd: 1000,
    });
    const r = await runAiMany(task, [{ sku: 'A' }, { sku: 'B' }], { now: true, deps: d });
    expect(r).toEqual([
      { status: 'skipped', reason: 'budget_exhausted' },
      { status: 'skipped', reason: 'budget_exhausted' },
    ]);
    expect(provider.calls).toHaveLength(0);
  });

  it('holds back the worst case of pending jobs, so a burst cannot overshoot', async () => {
    const provider = createMockProvider();
    // The reserve of one meta job is about 60 000 micro-USD (6000 tokens × 10); the budget fits one.
    const d = deps(provider, { budgetMicro: 70_000 });
    const r = await runAiMany(task, [{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }], { deps: d });
    expect(r.map((x) => x.status)).toEqual(['queued', 'queued', 'skipped']);
  });

  it('a raised budget lets work continue', async () => {
    const provider = createMockProvider();
    const d = deps(provider, { budgetMicro: 100 });
    d.store.rows.push({
      ...(await d.store.create({
        kind: 'meta',
        model: MODEL_SONNET,
        effort: 'medium',
        mode: 'SYNC',
        promptVersion: 1,
        inputHash: 'x',
        reservedMicroUsd: 0,
      })),
      status: 'SUCCEEDED',
      costMicroUsd: 500,
    });
    expect((await runAi(task, { sku: 'A' }, { now: true, deps: d })).status).toBe('skipped');
    const raised = { ...d, settings: settings({ budgetMicro: 20_000_000 }) };
    expect((await runAi(task, { sku: 'A' }, { now: true, deps: raised })).status).toBe('done');
  });
});

describe('batch flow', () => {
  it('submits one batch, polls it and matches results to jobs by custom_id', async () => {
    const provider = createMockProvider({ batchPollsUntilDone: 1 });
    const d = deps(provider);
    const queued = await runAiMany(task, [{ sku: 'A' }, { sku: 'B' }, { sku: 'C' }], { deps: d });
    expect(queued.map((q) => q.status)).toEqual(['queued', 'queued', 'queued']);
    expect(new Set(d.store.rows.map((r) => r.batchId)).size).toBe(1);
    expect(d.store.rows.every((r) => r.mode === 'BATCH' && r.status === 'PENDING')).toBe(true);
    expect(d.store.rows[0]!.reservedMicroUsd).toBeGreaterThan(0);

    expect(await collectBatches(d)).toMatchObject({ batches: 0, finished: 0 }); // still processing
    const done = await collectBatches(d);
    expect(done).toMatchObject({ batches: 1, finished: 3, failed: 0 });
    expect(d.store.rows.map((r) => (r.output as { title: string }).title)).toEqual([
      'Title A',
      'Title B',
      'Title C',
    ]);
    for (const r of d.store.rows) {
      expect(r).toMatchObject({ status: 'SUCCEEDED', reservedMicroUsd: 0 });
      expect(r.costMicroUsd).toBe(
        costMicroUsd(
          {
            inputTokens: r.tokensIn,
            outputTokens: r.tokensOut,
            cacheReadTokens: r.cacheReadTokens,
            cacheWriteTokens: r.cacheWriteTokens,
          },
          DEFAULT_PRICES[MODEL_SONNET]!,
          'batch',
        ),
      );
    }
    // The same prompt is reused afterwards, no second batch.
    const again = await runAi(task, { sku: 'A' }, { deps: d });
    expect(again).toMatchObject({ status: 'done', reused: true });
  });

  it('does not queue the same prompt twice while it is pending', async () => {
    const d = deps(createMockProvider({ batchPollsUntilDone: 5 }));
    const [a] = await runAiMany(task, [{ sku: 'A' }], { deps: d });
    const [b] = await runAiMany(task, [{ sku: 'A' }], { deps: d });
    expect(b).toEqual(a);
    expect(d.store.rows).toHaveLength(1);
  });

  it('fails the jobs a finished batch has no result for, and releases their reserve', async () => {
    const provider = createMockProvider();
    const d = deps(provider);
    await runAiMany(task, [{ sku: 'A' }], { deps: d });
    // The process restarted: the (mock) batch is unknown, so it comes back ended and empty.
    const fresh = { ...d, provider: createMockProvider() };
    expect(await collectBatches(fresh)).toMatchObject({ failed: 1 });
    expect(d.store.rows[0]).toMatchObject({
      status: 'FAILED',
      error: 'missing_result',
      reservedMicroUsd: 0,
    });
  });

  it('fails a job whose answer does not fit the schema', async () => {
    const provider = createMockProvider();
    const d = deps(provider);
    await runAiMany({ ...task, mockOutput: () => ({ title: 'x' }) }, [{ sku: 'A' }], { deps: d });
    const bad: AiProvider = {
      ...provider,
      async fetchBatch() {
        return {
          done: true,
          results: [
            {
              customId: d.store.rows[0]!.id,
              model: MODEL_SONNET,
              usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 },
              text: '{"nope":1}',
              error: null,
            },
          ],
        };
      },
    };
    expect(await collectBatches({ ...d, provider: bad })).toMatchObject({ failed: 1 });
    expect(d.store.rows[0]).toMatchObject({ status: 'FAILED', error: 'invalid_output' });
    expect(d.store.rows[0]!.costMicroUsd).toBeGreaterThan(0);
  });

  it('expires jobs that stayed pending too long', async () => {
    const d = deps(createMockProvider({ batchPollsUntilDone: 99 }));
    await runAiMany(task, [{ sku: 'A' }], { deps: d });
    const later = { ...d, now: () => new Date(NOW.getTime() + 26 * 3_600_000) };
    expect(await collectBatches(later)).toMatchObject({ expired: 1 });
    expect(d.store.rows[0]).toMatchObject({ status: 'FAILED', error: 'expired' });
  });
});

describe('rate limits', () => {
  it('moves a sync item to the batch path on 429 or 529', async () => {
    for (const kind of ['rate_limit', 'overloaded'] as const) {
      const base = createMockProvider();
      const provider: AiProvider = {
        ...base,
        async complete() {
          throw new AiProviderError(kind);
        },
      };
      const d = deps(provider);
      const r = await runAi(task, { sku: 'A' }, { now: true, deps: d });
      expect(r.status).toBe('queued');
      expect(d.store.rows[0]).toMatchObject({ mode: 'BATCH', status: 'PENDING' });
      expect(d.store.rows[0]!.batchId).toBeTruthy();
    }
  });

  it('does not retry other errors through the batch', async () => {
    const provider: AiProvider = {
      ...createMockProvider(),
      async complete() {
        throw new AiProviderError('auth');
      },
    };
    const d = deps(provider);
    expect(await runAi(task, { sku: 'A' }, { now: true, deps: d })).toMatchObject({
      status: 'failed',
      error: 'auth',
    });
  });
});

describe('routing through settings', () => {
  it('uses the overridden model, effort and token cap', async () => {
    const provider = createMockProvider();
    const d = deps(provider, {
      routes: { meta: { model: 'claude-haiku-5-5', effort: 'low', maxTokens: 1500 } },
    });
    await runAi(task, { sku: 'A' }, { now: true, deps: d });
    expect(provider.calls[0]).toMatchObject({
      model: 'claude-haiku-5-5',
      effort: 'low',
      maxTokens: 1500,
    });
    expect(d.store.rows[0]!.model).toBe('claude-haiku-5-5');
  });

  it('skips when the routed model has no price', async () => {
    const d = deps(createMockProvider(), { routes: { meta: { model: 'claude-unpriced-1' } } });
    expect(await runAi(task, { sku: 'A' }, { now: true, deps: d })).toEqual({
      status: 'skipped',
      reason: 'no_price',
    });
  });
});
