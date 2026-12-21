/**
 * AI cost control (S7.1): what a call costs from the `usage` of the response, the monthly budget states and
 * the model router. Pure functions; the price table and the routes come from settings (SPEC-GROWTH ch. 6).
 * Money is integer micro-USD (1 USD = 1 000 000); a price is integer micro-USD per million tokens, so the
 * arithmetic is exact and rounded once at the end.
 */

export const MODEL_HAIKU = 'claude-haiku-5-5';
export const MODEL_SONNET = 'claude-sonnet-5-5';
export const MODEL_OPUS = 'claude-opus-5-5';

export type AiUsage = {
  /** Fresh (uncached) input tokens, as the API reports `usage.input_tokens`. */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
};

/** Micro-USD per million tokens. */
export type ModelPrice = { input: number; output: number; cacheRead: number; cacheWrite: number };
export type PriceTable = Record<string, ModelPrice>;
export type AiMode = 'sync' | 'batch';

/** Defaults from the published prices; the cache write is the 5-minute rate (1.25 × input). Editable in the admin. */
export const DEFAULT_PRICES: PriceTable = {
  [MODEL_HAIKU]: { input: 100_000, output: 500_000, cacheRead: 10_000, cacheWrite: 125_000 },
  [MODEL_SONNET]: {
    input: 2_000_000,
    output: 10_000_000,
    cacheRead: 100_000,
    cacheWrite: 2_500_000,
  },
  [MODEL_OPUS]: { input: 4_000_000, output: 20_000_000, cacheRead: 200_000, cacheWrite: 5_000_000 },
};
export const DEFAULT_BATCH_DISCOUNT_PERCENT = 50;

const tokens = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0);

/** The cost of one call from the usage the API reported, in micro-USD (integer). */
export function costMicroUsd(
  usage: AiUsage,
  price: ModelPrice,
  mode: AiMode,
  batchDiscountPercent: number = DEFAULT_BATCH_DISCOUNT_PERCENT,
): number {
  const raw =
    tokens(usage.inputTokens) * price.input +
    tokens(usage.outputTokens) * price.output +
    tokens(usage.cacheReadTokens) * price.cacheRead +
    tokens(usage.cacheWriteTokens) * price.cacheWrite;
  const factor = mode === 'batch' ? 1 - Math.min(100, Math.max(0, batchDiscountPercent)) / 100 : 1;
  return Math.round((raw * factor) / 1_000_000);
}

/** Upper bound of a request's cost before it runs: the input size (about 4 characters a token) and the full output cap. */
export function estimateReserveMicroUsd(
  req: { inputChars: number; maxTokens: number },
  price: ModelPrice,
  mode: AiMode,
  batchDiscountPercent: number = DEFAULT_BATCH_DISCOUNT_PERCENT,
): number {
  return costMicroUsd(
    {
      inputTokens: Math.ceil(tokens(req.inputChars) / 4),
      outputTokens: req.maxTokens,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    },
    price,
    mode,
    batchDiscountPercent,
  );
}

/** A decimal USD amount ("20", "0,05") as integer micro-USD; null if it is not a non-negative number. */
export function usdToMicro(value: number | string): number | null {
  const n = typeof value === 'number' ? value : Number(value.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || value === '') return null;
  return Math.round(n * 1_000_000);
}
export const microToUsd = (micro: number): number => micro / 1_000_000;

export type BudgetState = 'ok' | 'warn' | 'exhausted';

/** `percent` is the used share of the budget, rounded down (100 when there is no budget). */
export function budgetState(
  spentMicro: number,
  budgetMicro: number,
  warnPercent = 80,
): { state: BudgetState; percent: number } {
  if (budgetMicro <= 0) return { state: 'exhausted', percent: 100 };
  const percent = Math.floor((Math.max(0, spentMicro) * 100) / budgetMicro);
  if (spentMicro >= budgetMicro) return { state: 'exhausted', percent: Math.min(percent, 999) };
  return { state: percent >= warnPercent ? 'warn' : 'ok', percent };
}
export const DEFAULT_BUDGET_MICRO = 20_000_000;

export const AI_TASKS = [
  'quality_check',
  'classify',
  'alt_text',
  'learning_note',
  'daily_summary',
  'meta',
  'product_copy',
  'category_text',
  'email',
  'social',
  'ad_creative',
  'translation',
  'seo_daily',
  'weekly_report',
  'strategy',
  'guide',
  'campaign_review',
] as const;
export type AiTask = (typeof AI_TASKS)[number];
export const isAiTask = (v: unknown): v is AiTask => AI_TASKS.includes(v as AiTask);

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
const EFFORTS: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];
export type AiRoute = { model: string; effort: Effort; mode: AiMode; maxTokens: number };

const haiku = (maxTokens: number): AiRoute => ({
  model: MODEL_HAIKU,
  effort: 'low',
  mode: 'batch',
  maxTokens,
});
const sonnet = (maxTokens: number): AiRoute => ({
  model: MODEL_SONNET,
  effort: 'medium',
  mode: 'batch',
  maxTokens,
});

/**
 * The defaults of SPEC-GROWTH ch. 6. The effort is fixed per task type (changing it would invalidate the
 * prompt cache). `mode` is the default for scheduled work; the "generate now" buttons ask for sync.
 */
export const DEFAULT_ROUTES: Record<AiTask, AiRoute> = {
  quality_check: haiku(1000),
  classify: haiku(2000),
  alt_text: haiku(2000),
  learning_note: haiku(800),
  daily_summary: haiku(800),
  meta: sonnet(6000),
  product_copy: sonnet(8000),
  category_text: sonnet(6000),
  email: sonnet(4000),
  social: sonnet(3000),
  ad_creative: sonnet(4000),
  translation: sonnet(12_000),
  seo_daily: sonnet(8000),
  weekly_report: sonnet(4000),
  guide: sonnet(8000),
  campaign_review: haiku(1200),
  strategy: { model: MODEL_OPUS, effort: 'medium', mode: 'sync', maxTokens: 12_000 },
};

const MODEL_ID = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Per-task overrides from the settings, keeping only valid fields of known tasks. */
export function parseRouteOverrides(raw: unknown): Partial<Record<AiTask, Partial<AiRoute>>> {
  const out: Partial<Record<AiTask, Partial<AiRoute>>> = {};
  if (!isRecord(raw)) return out;
  for (const [task, v] of Object.entries(raw)) {
    if (!isAiTask(task) || !isRecord(v)) continue;
    const o: Partial<AiRoute> = {};
    if (typeof v.model === 'string' && MODEL_ID.test(v.model)) o.model = v.model;
    if (EFFORTS.includes(v.effort as Effort)) o.effort = v.effort as Effort;
    if (v.mode === 'sync' || v.mode === 'batch') o.mode = v.mode;
    if (
      typeof v.maxTokens === 'number' &&
      Number.isInteger(v.maxTokens) &&
      v.maxTokens >= 100 &&
      v.maxTokens <= 64_000
    )
      o.maxTokens = v.maxTokens;
    if (Object.keys(o).length) out[task] = o;
  }
  return out;
}

export function resolveRoute(
  task: AiTask,
  overrides: Partial<Record<AiTask, Partial<AiRoute>>> = {},
): AiRoute {
  return { ...DEFAULT_ROUTES[task], ...(overrides[task] ?? {}) };
}

/** The stored price table merged over the defaults; invalid rows are dropped. */
export function parsePriceTable(raw: unknown): PriceTable {
  const out: PriceTable = { ...DEFAULT_PRICES };
  if (!isRecord(raw)) return out;
  const ok = (n: unknown): n is number =>
    typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 1e9;
  for (const [model, v] of Object.entries(raw)) {
    if (!MODEL_ID.test(model) || !isRecord(v)) continue;
    if (ok(v.input) && ok(v.output) && ok(v.cacheRead) && ok(v.cacheWrite))
      out[model] = {
        input: v.input,
        output: v.output,
        cacheRead: v.cacheRead,
        cacheWrite: v.cacheWrite,
      };
  }
  return out;
}

export type BudgetAlertLevel = 'warn' | 'exhausted';

/**
 * Which budget e-mail is due: the 80 % warning once a month, the stop notice once a month, never the same one
 * twice. `notified` is what was sent last.
 */
export function alertToSend(
  state: BudgetState,
  notified: { month: string; level: BudgetAlertLevel } | null,
  month: string,
): BudgetAlertLevel | null {
  if (state === 'ok') return null;
  const sameMonth = notified?.month === month ? notified.level : null;
  if (state === 'warn') return sameMonth ? null : 'warn';
  return sameMonth === 'exhausted' ? null : 'exhausted';
}
