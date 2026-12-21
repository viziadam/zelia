import { Prisma } from '@/generated/prisma/client';
import {
  AI_TASKS,
  resolveRoute,
  type AiRoute,
  type AiTask,
  type PriceTable,
} from '@/domain/growth/ai-cost';
import { parseAiSettingsForm } from '@/domain/growth/ai-settings-form';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import {
  aiMockEnabled,
  getAiMode,
  getAiProvider,
  getAiSettings,
  getAnthropicKey,
  saveAiSettings,
  saveAnthropicKey,
  type AiMode,
  type AnthropicKeySource,
} from '@/server/ai/config';
import { getBudgetStatus, type BudgetStatus } from '@/server/ai/budget';
import { monthStart } from '@/server/ai/runner';
import { ensureAnthropicConnection, recordRun } from '@/server/suppliers/runs';

type Errors = { ok: false; errors: Record<string, string> };

export type AiReportRow = { key: string; jobs: number; tokens: number; costMicro: number };
export type AiView = {
  mode: AiMode;
  mock: boolean;
  keySource: AnthropicKeySource;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  budget: BudgetStatus;
  batchDiscountPercent: number;
  routes: Record<AiTask, AiRoute>;
  prices: PriceTable;
  /** The current budget month, by day (Bucharest), by task and by model. */
  report: { days: AiReportRow[]; tasks: AiReportRow[]; models: AiReportRow[] };
  recent: {
    id: string;
    kind: string;
    model: string;
    mode: 'SYNC' | 'BATCH';
    status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
    costMicro: number;
    createdAt: string;
    error: string | null;
  }[];
};

type Agg = { key: string; jobs: bigint; tokens: bigint | null; cost: bigint | null };
const rows = (r: Agg[]): AiReportRow[] =>
  r.map((x) => ({
    key: x.key,
    jobs: Number(x.jobs),
    tokens: Number(x.tokens ?? 0),
    costMicro: Number(x.cost ?? 0),
  }));

async function loadReport(since: Date): Promise<AiView['report']> {
  const tokens = Prisma.sql`"tokensIn" + "tokensOut" + "cacheReadTokens" + "cacheWriteTokens"`;
  const [days, tasks, models] = await Promise.all([
    prisma.$queryRaw<Agg[]>`
      SELECT to_char(("createdAt" AT TIME ZONE 'Europe/Bucharest')::date, 'YYYY-MM-DD') AS key,
             count(*) AS jobs, sum(${tokens}) AS tokens, sum("costMicroUsd") AS cost
      FROM "AiJob" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 1 DESC`,
    prisma.$queryRaw<Agg[]>`
      SELECT kind AS key, count(*) AS jobs, sum(${tokens}) AS tokens, sum("costMicroUsd") AS cost
      FROM "AiJob" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 4 DESC, 1`,
    prisma.$queryRaw<Agg[]>`
      SELECT model AS key, count(*) AS jobs, sum(${tokens}) AS tokens, sum("costMicroUsd") AS cost
      FROM "AiJob" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 4 DESC, 1`,
  ]);
  return { days: rows(days), tasks: rows(tasks), models: rows(models) };
}

export async function getAiView(now = new Date()): Promise<AiView> {
  const settings = await getAiSettings();
  const conn = await prisma.integrationConnection.findUnique({ where: { type: 'ANTHROPIC' } });
  const recent = await prisma.aiJob.findMany({ orderBy: { createdAt: 'desc' }, take: 15 });
  return {
    mode: await getAiMode(),
    mock: aiMockEnabled(),
    keySource: (await getAnthropicKey()).source,
    lastTestAt: conn?.lastTestAt?.toISOString() ?? null,
    lastTestOk: conn?.lastTestOk ?? null,
    budget: await getBudgetStatus(now),
    batchDiscountPercent: settings.batchDiscountPercent,
    routes: Object.fromEntries(
      AI_TASKS.map((t) => [t, resolveRoute(t, settings.routes)]),
    ) as Record<AiTask, AiRoute>,
    prices: settings.prices,
    report: await loadReport(monthStart(now)),
    recent: recent.map((j) => ({
      id: j.id,
      kind: j.kind,
      model: j.model,
      mode: j.mode,
      status: j.status,
      costMicro: j.costMicroUsd,
      createdAt: j.createdAt.toISOString(),
      error: j.error,
    })),
  };
}

/** Budget, routes and prices from the form; audited with the values (none of them is secret). */
export async function saveAiSettingsFromAdmin(
  adminId: string,
  form: Record<string, string>,
): Promise<{ ok: true } | Errors> {
  const before = await getAiSettings();
  const parsed = parseAiSettingsForm(form, Object.keys(before.prices));
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  // Models that are not in the form (none today) keep their prices.
  const next = { ...parsed.value, prices: { ...before.prices, ...parsed.value.prices } };
  await saveAiSettings(next);
  await writeAudit({
    adminUserId: adminId,
    action: 'ai.settings',
    entityType: 'Setting',
    before: { budgetMicro: before.budgetMicro, routes: before.routes },
    after: { budgetMicro: next.budgetMicro, routes: next.routes },
  });
  return { ok: true };
}

export async function saveAnthropicKeyFromAdmin(
  adminId: string,
  input: { apiKey: string; clear: boolean },
): Promise<{ ok: true } | Errors> {
  const had = (await getAnthropicKey()).source === 'admin';
  if (!(await saveAnthropicKey(input))) return { ok: false, errors: { apiKey: 'invalid' } };
  // The audit trail says that the key changed, never what it is.
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.anthropic.api_key',
    entityType: 'IntegrationConnection',
    before: { set: had },
    after: { set: input.clear ? false : input.apiKey.trim() ? true : had },
  });
  return { ok: true };
}

export type TestAiResult =
  { ok: true } | { ok: false; code: 'not_connected' | 'auth' | 'network' | 'error' };

/** A free request (token counting) that proves the key works; the mock always passes. */
export async function testAnthropic(): Promise<TestAiResult> {
  const provider = await getAiProvider();
  if (!provider) return { ok: false, code: 'not_connected' };
  let result: TestAiResult = { ok: true };
  try {
    await provider.ping();
  } catch (e) {
    const kind = (e as { kind?: string }).kind;
    result = {
      ok: false,
      code:
        kind === 'auth' ? 'auth' : kind === 'network' || kind === 'timeout' ? 'network' : 'error',
    };
  }
  await ensureAnthropicConnection();
  await prisma.integrationConnection.update({
    where: { type: 'ANTHROPIC' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    connection: 'ANTHROPIC',
    job: 'ai-test',
    ok: result.ok,
    error: result.ok ? null : result.code,
  });
  return result;
}
