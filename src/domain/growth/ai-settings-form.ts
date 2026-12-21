/**
 * The AI settings form (S7.1): turns the posted strings into validated settings, or into the list of fields
 * that are wrong. Prices are entered in USD per million tokens and kept as integer micro-USD. Pure.
 */
import {
  AI_TASKS,
  DEFAULT_ROUTES,
  usdToMicro,
  type AiMode,
  type AiRoute,
  type AiTask,
  type Effort,
  type PriceTable,
} from './ai-cost';

export const EFFORT_CHOICES: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

export type AiSettingsInput = {
  budgetMicro: number;
  batchDiscountPercent: number;
  routes: Partial<Record<AiTask, Partial<AiRoute>>>;
  prices: PriceTable;
};

export type AiSettingsParse =
  { ok: true; value: AiSettingsInput } | { ok: false; errors: Record<string, 'invalid'> };

const num = (v: string | undefined): number => Number((v ?? '').trim().replace(',', '.'));

/** `models` are the models of the current price table; routes may only use those. */
export function parseAiSettingsForm(f: Record<string, string>, models: string[]): AiSettingsParse {
  const errors: Record<string, 'invalid'> = {};
  const budget = usdToMicro(f.budgetUsd ?? '');
  if (budget === null || budget > 10_000_000_000) errors.budgetUsd = 'invalid';
  const discount = num(f.batchDiscount);
  if (!Number.isInteger(discount) || discount < 0 || discount > 100)
    errors.batchDiscount = 'invalid';

  const prices: PriceTable = {};
  for (const m of models) {
    const row = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    for (const k of Object.keys(row) as (keyof typeof row)[]) {
      const micro = usdToMicro(f[`price.${m}.${k}`] ?? '');
      if (micro === null || micro > 1_000_000_000) errors[`price.${m}.${k}`] = 'invalid';
      else row[k] = micro;
    }
    prices[m] = row;
  }

  const routes: AiSettingsInput['routes'] = {};
  for (const task of AI_TASKS) {
    const def = DEFAULT_ROUTES[task];
    const model = f[`route.${task}.model`] ?? def.model;
    const effort = (f[`route.${task}.effort`] ?? def.effort) as Effort;
    const mode = (f[`route.${task}.mode`] ?? def.mode) as AiMode;
    const maxTokens =
      f[`route.${task}.maxTokens`] === undefined
        ? def.maxTokens
        : num(f[`route.${task}.maxTokens`]);
    if (!models.includes(model)) errors[`route.${task}.model`] = 'invalid';
    if (!EFFORT_CHOICES.includes(effort)) errors[`route.${task}.effort`] = 'invalid';
    if (mode !== 'sync' && mode !== 'batch') errors[`route.${task}.mode`] = 'invalid';
    if (!Number.isInteger(maxTokens) || maxTokens < 100 || maxTokens > 64_000)
      errors[`route.${task}.maxTokens`] = 'invalid';
    // Only differences from the defaults are stored, so improved defaults keep applying.
    const diff: Partial<AiRoute> = {};
    if (model !== def.model) diff.model = model;
    if (effort !== def.effort) diff.effort = effort;
    if (mode !== def.mode) diff.mode = mode;
    if (maxTokens !== def.maxTokens) diff.maxTokens = maxTokens;
    if (Object.keys(diff).length) routes[task] = diff;
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: { budgetMicro: budget!, batchDiscountPercent: discount, routes, prices },
  };
}
