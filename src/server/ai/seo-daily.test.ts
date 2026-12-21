import { describe, expect, it } from 'vitest';
import { defaultVoice } from '@/domain/growth/brand-voice';
import type { Opportunity } from '@/domain/growth/opportunities';
import { emptyPriceFacts } from '@/domain/growth/quality-checks';
import { defaultAutopilot, type AutopilotSettings } from '@/domain/growth/recommendations';
import type { PlannedTask } from '@/domain/growth/seo-suggestions';
import { memoryStore as memoryRecStore } from '@/server/growth/rec-test-support';
import { collectBatches } from './runner';
import {
  collectSeoSuggestions,
  submitSeoSuggestions,
  type SeoDailyDeps,
  type SuggestionContext,
  type SuggestionRow,
  type SuggestionStore,
} from './seo-daily';
import { testDeps } from './test-support';

function memorySuggestionStore(): SuggestionStore & { rows: SuggestionRow[] } {
  const rows: SuggestionRow[] = [];
  let n = 0;
  return {
    rows,
    async create(r) {
      const row: SuggestionRow = { id: `s${++n}`, status: 'pending', detail: [], ...r };
      rows.push(row);
      return row;
    },
    async pending() {
      return rows.filter((r) => r.status === 'pending');
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
  };
}

const opp = (rule: Opportunity['rule'], over: Partial<Opportunity> = {}): Opportunity => ({
  key: `${rule}:/p/rucsac`,
  rule,
  types: [],
  locale: 'ro',
  url: '/p/rucsac',
  score: 40,
  evidence: {
    query: 'rucsac impermeabil',
    impressions: 400,
    ctr: 50,
    expectedCtr: 1100,
    position: 300,
  },
  ...over,
});
const context = (over: Partial<SuggestionContext> = {}): SuggestionContext => ({
  opp: opp('ctr_gap'),
  pageKind: 'product',
  entityId: 'p1',
  locale: 'ro',
  name: 'Rucsac Aero',
  facts: 'Rucsac pentru oraș.',
  currentTitle: 'Rucsac Aero | Magazin',
  currentDescription: 'scurt',
  existingText: null,
  queries: ['rucsac impermeabil'],
  productNames: [],
  offered: [{ url: '/p/troler', name: 'Troler cabină' }],
  fields: ['seoTitle', 'seoDescription'],
  ...over,
});
const task = (c: SuggestionContext, t: PlannedTask['task']) => ({
  planned: { opp: c.opp, task: t, pageKind: c.pageKind } satisfies PlannedTask,
  context: c,
});

function setup(levels: Partial<AutopilotSettings> = {}) {
  const ai = testDeps();
  const store = memorySuggestionStore();
  const recStore = memoryRecStore();
  const deps: SeoDailyDeps = {
    ai,
    store,
    rec: {
      store: recStore,
      applierFor: () => null,
      autopilot: async () => ({ ...defaultAutopilot(), ...levels }),
      audit: async () => undefined,
    },
    promptContext: async (locale) => ({
      voice: defaultVoice(locale),
      glossary: [],
      glossaryLocales: [locale],
      examples: [],
      learnings: ['Titles with the product type first got more clicks.'],
    }),
    gateFacts: async (c) => ({
      prices: emptyPriceFacts(),
      product: { text: `${c.name}\n${c.facts}` },
      links: { ownHosts: ['zellia.ro'], requireUtm: false },
    }),
    now: () => new Date('2026-12-10T10:00:00Z'),
  };
  return { ai, store, recStore, deps };
}

describe('meta task', () => {
  it('makes a title and a description recommendation from the first variants that pass the gate', async () => {
    const { deps, recStore, store } = setup();
    const r = await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps });
    expect(r).toMatchObject({ created: 1, gateFailed: 0, failed: 0, stopped: null });
    expect(recStore.rows.map((x) => x.type)).toEqual(['meta_rewrite', 'meta_rewrite']);
    const [title, desc] = recStore.rows;
    expect(title).toMatchObject({
      source: 'ai',
      status: 'new',
      proposed: { kind: 'product', id: 'p1', locale: 'ro', field: 'seoTitle' },
      evidence: { key: 'ctr_gap:/p/rucsac', rule: 'ctr_gap' },
    });
    expect((title!.proposed as { text: string }).text.length).toBeLessThanOrEqual(60);
    const d = (desc!.proposed as { text: string }).text;
    expect(d.length).toBeGreaterThanOrEqual(120);
    expect(d.length).toBeLessThanOrEqual(160);
    expect(store.rows[0]).toMatchObject({ status: 'done', key: 'ctr_gap:/p/rucsac' });
  });

  it('uses the missing_meta_description type when the page has no description', async () => {
    const { deps, recStore } = setup();
    const c = context({
      opp: opp('weak_meta', { evidence: { problems: ['description_missing'] } }),
      currentDescription: null,
      fields: ['seoDescription'],
    });
    await submitSeoSuggestions([task(c, 'meta')], { now: true, deps });
    expect(recStore.rows.map((x) => x.type)).toEqual(['missing_meta_description']);
  });

  it('puts the learnings and the brand voice into the cached prefix, the facts into the user part', async () => {
    const { deps, ai } = setup();
    await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps });
    const call = ai.provider.calls[0]!;
    expect(call.prefix.join('\n')).toContain('LEARNINGS FROM MEASURED RESULTS');
    expect(call.prefix.join('\n')).toContain('BRAND VOICE (ro)');
    expect(call.user).toContain('Rucsac pentru oraș.');
    expect(call.user).toContain('rucsac impermeabil');
    expect(call.model).toBe('claude-sonnet-5-5');
  });

  it('puts nothing in the inbox when no variant passes the quality gate', async () => {
    const { deps, recStore, store } = setup();
    const c = context({ name: 'Rucsac [[low]]', fields: ['seoDescription'] });
    const r = await submitSeoSuggestions([task(c, 'meta')], { now: true, deps });
    expect(r).toMatchObject({ created: 0, gateFailed: 1 });
    expect(recStore.rows).toHaveLength(0);
    expect(store.rows[0]!.status).toBe('gate_failed');
    expect(store.rows[0]!.detail.length).toBeGreaterThan(0);
  });

  it('respects an autopilot level 0 (nothing is created) and ends the task as gate_failed with a reason', async () => {
    const { deps, recStore, store } = setup({ seo_meta: 0 });
    await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps });
    expect(recStore.rows).toHaveLength(0);
    expect(store.rows[0]!.detail).toEqual(['nothing_to_suggest']);
  });
});

describe('category text and ideas', () => {
  it('makes a category_text recommendation for the category bottom text', async () => {
    const { deps, recStore } = setup();
    const c = context({
      opp: opp('near_first_page', { key: 'near_first_page:/geanti', url: '/geanti' }),
      pageKind: 'category',
      entityId: 'c1',
      name: 'Genți',
      existingText: 'Textul vechi.',
      fields: [],
    });
    await submitSeoSuggestions([task(c, 'category_text')], { now: true, deps });
    expect(recStore.rows).toHaveLength(1);
    expect(recStore.rows[0]).toMatchObject({
      type: 'category_text',
      proposed: { kind: 'category', id: 'c1', locale: 'ro' },
    });
    expect((recStore.rows[0]!.proposed as { text: string }).text).toContain('Textul vechi.');
  });

  it('makes an internal link to an offered page and a guide idea, never to an invented address', async () => {
    const { deps, recStore } = setup();
    const c = context({
      opp: opp('near_first_page', { key: 'near_first_page:/p/rucsac' }),
      fields: [],
    });
    await submitSeoSuggestions([task(c, 'ideas')], { now: true, deps });
    expect(recStore.rows.map((x) => x.type)).toEqual(['internal_link', 'guide_idea']);
    expect(recStore.rows[0]!.proposed).toEqual({
      fromUrl: '/p/rucsac',
      toUrl: '/p/troler',
      anchor: 'Troler cabină',
    });
    expect(recStore.rows[1]!.proposed).toMatchObject({ queries: ['rucsac impermeabil'] });
  });
});

describe('batch path and limits', () => {
  it('waits for the batch, then collects it into recommendations', async () => {
    const { deps, store, recStore, ai } = setup();
    const r = await submitSeoSuggestions([task(context(), 'meta')], { deps });
    expect(r).toMatchObject({ created: 0 });
    expect(store.rows[0]!.status).toBe('pending');
    expect(await collectSeoSuggestions(deps)).toEqual({ created: 0, ended: 0 });
    await collectBatches(ai);
    expect(await collectSeoSuggestions(deps)).toEqual({ created: 1, ended: 1 });
    expect(recStore.rows.length).toBe(2);
    expect(store.rows[0]!.status).toBe('done');
  });

  it('records a failed batch job without a recommendation', async () => {
    const { deps, store, recStore, ai } = setup();
    await submitSeoSuggestions([task(context(), 'meta')], { deps });
    ai.store.rows[0]!.status = 'FAILED';
    ai.store.rows[0]!.error = 'expired';
    await collectSeoSuggestions(deps);
    expect(store.rows[0]).toMatchObject({ status: 'failed', detail: ['expired'] });
    expect(recStore.rows).toHaveLength(0);
  });

  it('creates nothing without a connection or once the budget is used up', async () => {
    const a = setup();
    a.ai.provider = null as never;
    expect(
      await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps: a.deps }),
    ).toMatchObject({
      created: 0,
      stopped: 'not_connected',
    });
    expect(a.store.rows).toHaveLength(0);
    const b = setup();
    b.ai.settings.budgetMicro = 0;
    expect(
      await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps: b.deps }),
    ).toMatchObject({
      stopped: 'budget_exhausted',
    });
    expect(b.recStore.rows).toHaveLength(0);
  });

  it('does not pay twice for the same prompt', async () => {
    const { deps, ai } = setup();
    await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps });
    const calls = ai.provider.calls.length;
    await submitSeoSuggestions([task(context(), 'meta')], { now: true, deps });
    const metaCalls = ai.provider.calls.filter((c) => c.user.includes('Page type')).length;
    expect(metaCalls).toBe(1);
    expect(ai.provider.calls.length).toBeLessThanOrEqual(calls + 6);
  });
});
