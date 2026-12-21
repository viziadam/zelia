import { describe, expect, it } from 'vitest';
import { DEFAULT_PRICES, DEFAULT_ROUTES, MODEL_HAIKU, MODEL_SONNET } from './ai-cost';
import { parseAiSettingsForm } from './ai-settings-form';

const models = Object.keys(DEFAULT_PRICES);
/** A form that posts exactly the defaults. */
function defaults(): Record<string, string> {
  const f: Record<string, string> = { budgetUsd: '20', batchDiscount: '50' };
  for (const [m, p] of Object.entries(DEFAULT_PRICES))
    for (const [k, v] of Object.entries(p)) f[`price.${m}.${k}`] = String(v / 1_000_000);
  for (const [t, r] of Object.entries(DEFAULT_ROUTES)) {
    f[`route.${t}.model`] = r.model;
    f[`route.${t}.effort`] = r.effort;
    f[`route.${t}.mode`] = r.mode;
    f[`route.${t}.maxTokens`] = String(r.maxTokens);
  }
  return f;
}

describe('parseAiSettingsForm', () => {
  it('accepts the defaults and stores no route overrides', () => {
    const r = parseAiSettingsForm(defaults(), models);
    expect(r).toMatchObject({
      ok: true,
      value: { budgetMicro: 20_000_000, batchDiscountPercent: 50, routes: {} },
    });
    if (r.ok) expect(r.value.prices).toEqual(DEFAULT_PRICES);
  });
  it('stores only what differs from the defaults', () => {
    const f = { ...defaults(), 'route.meta.model': MODEL_HAIKU, 'route.meta.maxTokens': '3000' };
    const r = parseAiSettingsForm(f, models);
    expect(r).toMatchObject({ ok: true });
    if (r.ok) expect(r.value.routes).toEqual({ meta: { model: MODEL_HAIKU, maxTokens: 3000 } });
  });
  it('reads decimal USD with a comma and converts to micro-USD', () => {
    const f = { ...defaults(), budgetUsd: '12,5', [`price.${MODEL_SONNET}.input`]: '2,5' };
    const r = parseAiSettingsForm(f, models);
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.budgetMicro).toBe(12_500_000);
    expect(r.value.prices[MODEL_SONNET]!.input).toBe(2_500_000);
  });
  it('lists every wrong field', () => {
    const f = {
      ...defaults(),
      budgetUsd: '-1',
      batchDiscount: '150',
      'route.email.model': 'claude-not-priced',
      'route.email.effort': 'extreme',
      'route.email.mode': 'later',
      'route.email.maxTokens': '5',
      [`price.${MODEL_HAIKU}.output`]: 'abc',
    };
    const r = parseAiSettingsForm(f, models);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(Object.keys(r.errors).sort()).toEqual(
        [
          'budgetUsd',
          'batchDiscount',
          'route.email.model',
          'route.email.effort',
          'route.email.mode',
          'route.email.maxTokens',
          `price.${MODEL_HAIKU}.output`,
        ].sort(),
      );
  });
  it('allows a budget of zero (switches the AI off for the month)', () => {
    expect(parseAiSettingsForm({ ...defaults(), budgetUsd: '0' }, models)).toMatchObject({
      ok: true,
    });
  });
});
