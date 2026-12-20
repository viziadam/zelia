import { describe, expect, it } from 'vitest';
import {
  AI_TASKS,
  alertToSend,
  DEFAULT_PRICES,
  MODEL_HAIKU,
  MODEL_OPUS,
  MODEL_SONNET,
  budgetState,
  costMicroUsd,
  estimateReserveMicroUsd,
  microToUsd,
  parsePriceTable,
  parseRouteOverrides,
  resolveRoute,
  usdToMicro,
  type AiUsage,
} from './ai-cost';

const usage = (u: Partial<AiUsage>): AiUsage => ({
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  ...u,
});
const sonnet = DEFAULT_PRICES[MODEL_SONNET]!;

describe('costMicroUsd', () => {
  it('prices input and output by the per-million rate (Sonnet: 2 and 10 USD)', () => {
    // 1000 × 2 + 500 × 10 micro-USD
    expect(costMicroUsd(usage({ inputTokens: 1000, outputTokens: 500 }), sonnet, 'sync')).toBe(
      7000,
    );
  });
  it('prices cache reads and cache writes separately from fresh input', () => {
    expect(costMicroUsd(usage({ cacheReadTokens: 10_000 }), sonnet, 'sync')).toBe(1000);
    expect(costMicroUsd(usage({ cacheWriteTokens: 2000 }), sonnet, 'sync')).toBe(5000);
    expect(
      costMicroUsd(
        usage({
          inputTokens: 100,
          outputTokens: 100,
          cacheReadTokens: 10_000,
          cacheWriteTokens: 2000,
        }),
        sonnet,
        'sync',
      ),
    ).toBe(200 + 1000 + 1000 + 5000);
  });
  it('halves everything in batch mode, and the discount is configurable', () => {
    const u = usage({ inputTokens: 1000, outputTokens: 500 });
    expect(costMicroUsd(u, sonnet, 'batch')).toBe(3500);
    expect(costMicroUsd(u, sonnet, 'batch', 0)).toBe(7000);
  });
  it('handles the sub-micro Haiku cache-read rate and rounds once at the end', () => {
    const haiku = DEFAULT_PRICES[MODEL_HAIKU]!;
    // 100 tokens × 0.01 micro-USD = 1
    expect(costMicroUsd(usage({ cacheReadTokens: 100 }), haiku, 'sync')).toBe(1);
    // 3 tokens × 0.01 = 0.03 -> 0
    expect(costMicroUsd(usage({ cacheReadTokens: 3 }), haiku, 'sync')).toBe(0);
    expect(costMicroUsd(usage({ inputTokens: 15_000, outputTokens: 2_000 }), haiku, 'sync')).toBe(
      1500 + 1000,
    );
  });
  it('returns integers and never goes negative on bad input', () => {
    const c = costMicroUsd(usage({ inputTokens: 7, outputTokens: 3 }), sonnet, 'batch');
    expect(Number.isInteger(c)).toBe(true);
    expect(costMicroUsd(usage({ inputTokens: -5, outputTokens: NaN }), sonnet, 'sync')).toBe(0);
  });
});

describe('USD conversion', () => {
  it('converts decimal USD to integer micro-USD and back', () => {
    expect(usdToMicro(20)).toBe(20_000_000);
    expect(usdToMicro('0.05')).toBe(50_000);
    expect(usdToMicro('1,5')).toBe(1_500_000);
    expect(usdToMicro('x')).toBeNull();
    expect(usdToMicro(-1)).toBeNull();
    expect(microToUsd(1_234_567)).toBe(1.234567);
  });
});

describe('budgetState', () => {
  const budget = usdToMicro(20)!;
  it('is ok below 80 %', () => {
    expect(budgetState(usdToMicro(15.99)!, budget)).toMatchObject({ state: 'ok', percent: 79 });
  });
  it('warns from 80 % and stops at 100 %', () => {
    expect(budgetState(usdToMicro(16)!, budget).state).toBe('warn');
    expect(budgetState(usdToMicro(19.99)!, budget).state).toBe('warn');
    expect(budgetState(budget, budget)).toMatchObject({ state: 'exhausted', percent: 100 });
    expect(budgetState(budget * 2, budget).state).toBe('exhausted');
  });
  it('treats a budget of zero as exhausted and keeps the percent finite', () => {
    expect(budgetState(0, 0)).toMatchObject({ state: 'exhausted', percent: 100 });
  });
  it('honours a custom warning threshold', () => {
    expect(budgetState(500, 1000, 50).state).toBe('warn');
  });
});

describe('model router', () => {
  it('sends checks, classification and alt text to Haiku at low effort', () => {
    for (const task of ['quality_check', 'classify', 'alt_text', 'learning_note'] as const)
      expect(resolveRoute(task)).toMatchObject({ model: MODEL_HAIKU, effort: 'low' });
  });
  it('sends copy, translation and the daily work to Sonnet at medium effort, in batch', () => {
    for (const task of [
      'meta',
      'product_copy',
      'category_text',
      'email',
      'social',
      'ad_creative',
      'translation',
      'seo_daily',
      'weekly_report',
    ] as const)
      expect(resolveRoute(task)).toMatchObject({
        model: MODEL_SONNET,
        effort: 'medium',
        mode: 'batch',
      });
  });
  it('runs the monthly strategy on Opus, synchronously', () => {
    expect(resolveRoute('strategy')).toMatchObject({
      model: MODEL_OPUS,
      effort: 'medium',
      mode: 'sync',
    });
  });
  it('has a route with a positive token cap for every task', () => {
    for (const task of AI_TASKS) expect(resolveRoute(task).maxTokens).toBeGreaterThan(0);
  });
  it('applies overrides and ignores invalid ones', () => {
    const overrides = parseRouteOverrides({
      meta: { model: MODEL_HAIKU, effort: 'high', maxTokens: 3000, mode: 'sync' },
      email: { model: 'bad model!', effort: 'extreme', maxTokens: -1, mode: 'later' },
      unknown_task: { model: MODEL_HAIKU },
    });
    expect(resolveRoute('meta', overrides)).toEqual({
      model: MODEL_HAIKU,
      effort: 'high',
      maxTokens: 3000,
      mode: 'sync',
    });
    expect(resolveRoute('email', overrides)).toEqual(resolveRoute('email'));
    expect(Object.keys(overrides)).toEqual(['meta']);
  });
  it('accepts garbage settings without throwing', () => {
    expect(parseRouteOverrides(null)).toEqual({});
    expect(parseRouteOverrides('x')).toEqual({});
    expect(parseRouteOverrides([1])).toEqual({});
  });
});

describe('price table', () => {
  it('has the documented defaults in integer micro-USD per million tokens', () => {
    expect(DEFAULT_PRICES[MODEL_HAIKU]).toMatchObject({
      input: 100_000,
      output: 500_000,
      cacheRead: 10_000,
    });
    expect(DEFAULT_PRICES[MODEL_SONNET]).toMatchObject({
      input: 2_000_000,
      output: 10_000_000,
      cacheRead: 100_000,
    });
    expect(DEFAULT_PRICES[MODEL_OPUS]).toMatchObject({
      input: 4_000_000,
      output: 20_000_000,
      cacheRead: 200_000,
    });
  });
  it('merges a stored table over the defaults and drops invalid rows', () => {
    const t = parsePriceTable({
      [MODEL_SONNET]: {
        input: 3_000_000,
        output: 15_000_000,
        cacheRead: 300_000,
        cacheWrite: 3_750_000,
      },
      'claude-future': { input: 1, output: 2, cacheRead: 0, cacheWrite: 1 },
      broken: { input: 'x' },
    });
    expect(t[MODEL_SONNET]!.input).toBe(3_000_000);
    expect(t[MODEL_HAIKU]).toEqual(DEFAULT_PRICES[MODEL_HAIKU]);
    expect(t['claude-future']).toBeDefined();
    expect(t['broken']).toBeUndefined();
  });
});

describe('estimateReserveMicroUsd', () => {
  it('bounds the cost of a request by its input size and its token cap', () => {
    const route = resolveRoute('meta');
    const reserve = estimateReserveMicroUsd(
      { inputChars: 12_000, maxTokens: route.maxTokens },
      sonnet,
      'sync',
    );
    // ~3000 input tokens + the full output cap
    expect(reserve).toBe(3000 * 2 + route.maxTokens * 10);
    expect(
      estimateReserveMicroUsd({ inputChars: 12_000, maxTokens: route.maxTokens }, sonnet, 'batch'),
    ).toBe(Math.round(reserve / 2));
  });
});

describe('alertToSend', () => {
  it('sends nothing while the budget is fine', () => {
    expect(alertToSend('ok', null, '2026-12')).toBeNull();
  });
  it('warns once a month, then announces the stop once', () => {
    expect(alertToSend('warn', null, '2026-12')).toBe('warn');
    expect(alertToSend('warn', { month: '2026-12', level: 'warn' }, '2026-12')).toBeNull();
    expect(alertToSend('exhausted', { month: '2026-12', level: 'warn' }, '2026-12')).toBe(
      'exhausted',
    );
    expect(
      alertToSend('exhausted', { month: '2026-12', level: 'exhausted' }, '2026-12'),
    ).toBeNull();
  });
  it('goes straight to the stop notice when the warning was skipped', () => {
    expect(alertToSend('exhausted', null, '2026-12')).toBe('exhausted');
  });
  it('starts over in a new month, and does not warn again after the stop notice', () => {
    expect(alertToSend('warn', { month: '2026-11', level: 'exhausted' }, '2026-12')).toBe('warn');
    expect(alertToSend('warn', { month: '2026-12', level: 'exhausted' }, '2026-12')).toBeNull();
  });
});
