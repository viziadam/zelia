import { createHash } from 'node:crypto';
import type { ZodType } from 'zod';
import {
  budgetState,
  costMicroUsd,
  estimateReserveMicroUsd,
  resolveRoute,
  type AiMode,
  type AiTask,
  type AiUsage,
} from '@/domain/growth/ai-cost';
import { bucharestParts } from '@/server/growth/gsc-run';
import { getAiProvider, getAiSettings, type AiSettings } from './config';
import {
  AiProviderError,
  DEFERRABLE,
  parseStructured,
  type AiProvider,
  type AiRequest,
} from './provider';
import { prismaAiJobStore, type AiJobRow, type AiJobStore } from './store';

/**
 * A prompt of the registry (S7.2 adds the versioned prompts): the stable prefix, the per-item part, the output
 * schema and the recorded answer for the mock. A change to the prompt is a new `promptVersion`.
 */
export type AiTaskDef<I, O> = {
  kind: AiTask;
  promptVersion: number;
  prefix: () => string[];
  user: (input: I) => string;
  schema: ZodType<O>;
  mockOutput: (input: I) => O;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the registry holds tasks of every input type
const registry = new Map<string, AiTaskDef<any, any>>();
export function registerAiTask<I, O>(def: AiTaskDef<I, O>): AiTaskDef<I, O> {
  registry.set(def.kind, def);
  return def;
}

export type AiDeps = {
  store: AiJobStore;
  provider: AiProvider | null;
  settings: AiSettings;
  now: () => Date;
};

export async function liveDeps(): Promise<AiDeps> {
  return {
    store: prismaAiJobStore,
    provider: await getAiProvider(),
    settings: await getAiSettings(),
    now: () => new Date(),
  };
}

export type RunOutcome<O> =
  | { status: 'done'; jobId: string; output: O; reused: boolean }
  | { status: 'queued'; jobId: string }
  | { status: 'skipped'; reason: 'not_connected' | 'budget_exhausted' | 'no_price' }
  | { status: 'failed'; jobId: string; error: string };

/** The first instant of the current month in Bucharest, as a UTC date (the budget month). */
export function monthStart(now: Date): Date {
  const [y, m] = bucharestParts(now).day.split('-').map(Number) as [number, number];
  for (const off of [2, 3]) {
    const c = new Date(Date.UTC(y, m - 1, 1, -off));
    if (bucharestParts(c).day.endsWith('-01') && bucharestParts(c).hour === 0) return c;
  }
  return new Date(Date.UTC(y, m - 1, 1));
}

export const monthKey = (now: Date): string => bucharestParts(now).day.slice(0, 7);

export async function monthSpend(deps: Pick<AiDeps, 'store' | 'now'>): Promise<number> {
  const { cost, reserved } = await deps.store.spent(monthStart(deps.now()));
  return cost + reserved;
}

const hashPrompt = (parts: unknown): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

function usagePatch(usage: AiUsage) {
  return {
    tokensIn: usage.inputTokens,
    tokensOut: usage.outputTokens,
    cacheReadTokens: usage.cacheReadTokens,
    cacheWriteTokens: usage.cacheWriteTokens,
  };
}

async function succeed(
  deps: AiDeps,
  job: AiJobRow,
  usage: AiUsage,
  output: unknown,
): Promise<void> {
  const price = deps.settings.prices[job.model];
  const cost = price
    ? costMicroUsd(
        usage,
        price,
        job.mode === 'BATCH' ? 'batch' : 'sync',
        deps.settings.batchDiscountPercent,
      )
    : 0;
  await deps.store.update(job.id, {
    status: 'SUCCEEDED',
    ...usagePatch(usage),
    costMicroUsd: cost,
    reservedMicroUsd: 0,
    output,
    error: null,
    finishedAt: deps.now(),
  });
}

async function fail(
  deps: AiDeps,
  job: AiJobRow,
  error: string,
  usage?: AiUsage | null,
): Promise<void> {
  const price = deps.settings.prices[job.model];
  await deps.store.update(job.id, {
    status: 'FAILED',
    ...(usage ? usagePatch(usage) : {}),
    costMicroUsd:
      usage && price
        ? costMicroUsd(
            usage,
            price,
            job.mode === 'BATCH' ? 'batch' : 'sync',
            deps.settings.batchDiscountPercent,
          )
        : 0,
    reservedMicroUsd: 0,
    error: error.slice(0, 300),
    finishedAt: deps.now(),
  });
}

/** Submits the jobs as one batch; false (and the jobs failed) if the provider refused it. */
async function submit(deps: AiDeps, jobs: { job: AiJobRow; req: AiRequest }[]): Promise<boolean> {
  if (!jobs.length || !deps.provider) return true;
  try {
    const { batchId } = await deps.provider.submitBatch(
      jobs.map(({ job, req }) => ({ customId: job.id, request: req })),
    );
    for (const { job } of jobs) await deps.store.update(job.id, { mode: 'BATCH', batchId });
    return true;
  } catch (e) {
    const kind = e instanceof AiProviderError ? e.kind : 'unknown';
    for (const { job } of jobs) await fail(deps, job, `batch_submit_${kind}`);
    return false;
  }
}

/**
 * Runs one task for several inputs: sync (a "generate now" button) or as one batch (the default for scheduled
 * work). The same prompt is never paid twice, nothing runs while no provider is connected, and nothing runs once
 * the month's budget is used up. A 429/529 on a sync call moves the item to the batch path.
 */
export async function runAiMany<I, O>(
  def: AiTaskDef<I, O>,
  inputs: I[],
  opts: { now?: boolean; deps?: AiDeps } = {},
): Promise<RunOutcome<O>[]> {
  const deps = opts.deps ?? (await liveDeps());
  registerAiTask(def);
  const route = resolveRoute(def.kind, deps.settings.routes);
  const mode: AiMode = opts.now ? 'sync' : route.mode;
  const price = deps.settings.prices[route.model];
  const out: RunOutcome<O>[] = new Array(inputs.length);
  if (!deps.provider) return inputs.map(() => ({ status: 'skipped', reason: 'not_connected' }));
  if (!price) return inputs.map(() => ({ status: 'skipped', reason: 'no_price' }));

  const prefix = def.prefix();
  let held = await monthSpend(deps);
  const created: { index: number; job: AiJobRow; req: AiRequest }[] = [];

  for (const [index, input] of inputs.entries()) {
    const user = def.user(input);
    const inputHash = hashPrompt({
      kind: def.kind,
      v: def.promptVersion,
      model: route.model,
      effort: route.effort,
      prefix,
      user,
    });
    const existing = await deps.store.findReusable(def.kind, def.promptVersion, inputHash);
    if (existing?.status === 'SUCCEEDED') {
      const parsed = def.schema.safeParse(existing.output);
      if (parsed.success) {
        out[index] = { status: 'done', jobId: existing.id, output: parsed.data, reused: true };
        continue;
      }
    } else if (existing?.status === 'PENDING') {
      out[index] = { status: 'queued', jobId: existing.id };
      continue;
    }
    const reserve = estimateReserveMicroUsd(
      { inputChars: prefix.join('').length + user.length, maxTokens: route.maxTokens },
      price,
      mode,
      deps.settings.batchDiscountPercent,
    );
    // Hard stop: no job starts once the month is used up, or when its worst case would not fit any more.
    if (
      budgetState(held, deps.settings.budgetMicro).state === 'exhausted' ||
      held + reserve > deps.settings.budgetMicro
    ) {
      out[index] = { status: 'skipped', reason: 'budget_exhausted' };
      continue;
    }
    held += reserve;
    const job = await deps.store.create({
      kind: def.kind,
      model: route.model,
      effort: route.effort,
      mode: mode === 'sync' ? 'SYNC' : 'BATCH',
      promptVersion: def.promptVersion,
      inputHash,
      reservedMicroUsd: reserve,
    });
    created.push({
      index,
      job,
      req: {
        prefix,
        user,
        model: route.model,
        effort: route.effort,
        maxTokens: route.maxTokens,
        schema: def.schema,
        mockOutput: def.mockOutput(input),
      },
    });
  }

  if (mode === 'batch') {
    const ok = await submit(deps, created);
    for (const { index, job } of created)
      out[index] = ok
        ? { status: 'queued', jobId: job.id }
        : { status: 'failed', jobId: job.id, error: 'batch_submit' };
    return out;
  }

  const deferred: typeof created = [];
  for (const c of created) {
    try {
      const done = await deps.provider.complete(c.req);
      await succeed(deps, c.job, done.usage, done.output);
      out[c.index] = { status: 'done', jobId: c.job.id, output: done.output as O, reused: false };
    } catch (e) {
      const err = e instanceof AiProviderError ? e : new AiProviderError('unknown');
      if (DEFERRABLE.includes(err.kind)) {
        deferred.push(c);
        continue;
      }
      await fail(deps, c.job, err.kind, err.usage);
      out[c.index] = { status: 'failed', jobId: c.job.id, error: err.kind };
    }
  }
  if (deferred.length) {
    const ok = await submit(deps, deferred);
    for (const c of deferred)
      out[c.index] = ok
        ? { status: 'queued', jobId: c.job.id }
        : { status: 'failed', jobId: c.job.id, error: 'batch_submit' };
  }
  return out;
}

export async function runAi<I, O>(
  def: AiTaskDef<I, O>,
  input: I,
  opts: { now?: boolean; deps?: AiDeps } = {},
): Promise<RunOutcome<O>> {
  return (await runAiMany(def, [input], opts))[0]!;
}

export type CollectResult = { batches: number; finished: number; failed: number; expired: number };

const SYNC_STALE_MS = 30 * 60_000;
const BATCH_EXPIRY_MS = 25 * 3_600_000;

/** Polls the pending batches: matches results to jobs by `custom_id`, books the cost, fails what never came back. */
export async function collectBatches(deps?: AiDeps): Promise<CollectResult> {
  const d = deps ?? (await liveDeps());
  const res: CollectResult = { batches: 0, finished: 0, failed: 0, expired: 0 };
  const now = d.now().getTime();

  for (const job of await d.store.pendingOlderThan(new Date(now - SYNC_STALE_MS), 'SYNC')) {
    await fail(d, job, 'stale');
    res.expired += 1;
  }
  for (const job of await d.store.pendingOlderThan(new Date(now - BATCH_EXPIRY_MS), 'BATCH')) {
    await fail(d, job, 'expired');
    res.expired += 1;
  }
  if (!d.provider) return res;

  for (const { batchId, jobs } of await d.store.pendingBatches()) {
    let fetched;
    try {
      fetched = await d.provider.fetchBatch(batchId);
    } catch {
      continue; // try again on the next tick
    }
    if (!fetched.done) continue;
    res.batches += 1;
    const byId = new Map(fetched.results.map((r) => [r.customId, r]));
    for (const job of jobs) {
      const r = byId.get(job.id);
      const def = registry.get(job.kind);
      if (!r) {
        await fail(d, job, 'missing_result');
        res.failed += 1;
      } else if (r.error || r.text === null) {
        await fail(d, job, r.error ?? 'unknown', r.usage);
        res.failed += 1;
      } else if (!def) {
        await fail(d, job, 'unknown_task', r.usage);
        res.failed += 1;
      } else {
        try {
          const output = parseStructured(r.text, def.schema, r.usage ?? undefined);
          await succeed(
            d,
            job,
            r.usage ?? { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
            output,
          );
          res.finished += 1;
        } catch (e) {
          const err = e instanceof AiProviderError ? e : new AiProviderError('unknown');
          await fail(d, job, err.kind, err.usage ?? r.usage);
          res.failed += 1;
        }
      }
    }
  }
  return res;
}
