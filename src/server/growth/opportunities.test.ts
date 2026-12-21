import { describe, expect, it } from 'vitest';
import type { Opportunity } from '@/domain/growth/opportunities';
import { defaultAutopilot, type AutopilotSettings } from '@/domain/growth/recommendations';
import type { Applier } from './recommendation-appliers';
import { materializeRuleRecommendations } from './opportunities';
import { memoryStore } from './rec-test-support';
import type { RecDeps } from './recommendations';

const NOW = new Date('2026-12-10T12:00:00Z');
const redirect = (path = '/p/aero-40'): Opportunity => ({
  key: `redirect_404:${path}`,
  rule: 'redirect_404',
  types: ['redirect_404'],
  locale: 'ro',
  url: path,
  score: 12,
  evidence: { path, hits: 12, candidate: '/p/aero-40-l', similarity: 100 },
});
const alt: Opportunity = {
  key: 'missing_alt:i1:hu',
  rule: 'missing_alt',
  types: ['missing_alt_text'],
  locale: 'hu',
  url: '/hu/p/a',
  score: 3,
  evidence: { imageId: 'i1', productId: 'p1', productName: 'Aero hátizsák' },
};
const other: Opportunity = {
  key: 'ctr_gap:/p/a',
  rule: 'ctr_gap',
  types: ['meta_rewrite'],
  locale: 'ro',
  url: '/p/a',
  score: 40,
  evidence: {},
};

function setup(levels: Partial<AutopilotSettings> = {}) {
  const store = memoryStore();
  const applied: unknown[] = [];
  const applier: Applier = {
    editable: false,
    async apply(p) {
      applied.push(p);
      return { before: { value: null }, applied: { value: 'x' } };
    },
    async revert() {
      return 'ok';
    },
  };
  const deps: RecDeps = {
    store,
    applierFor: () => applier,
    autopilot: async () => ({ ...defaultAutopilot(), ...levels }),
    audit: async () => undefined,
  };
  return { store, deps, applied };
}

describe('materializeRuleRecommendations', () => {
  it('makes a redirect and an alt-text recommendation with the opportunity key in the evidence', async () => {
    const { store, deps } = setup();
    const r = await materializeRuleRecommendations([redirect(), alt, other], {
      taken: new Set(),
      deps,
      now: NOW,
    });
    expect(r).toEqual({ created: 2, skipped: 0 });
    expect(store.rows.map((x) => x.type)).toEqual(['redirect_404', 'missing_alt_text']);
    expect(store.rows[0]).toMatchObject({
      status: 'new',
      source: 'rule',
      proposed: { fromPath: '/p/aero-40', toPath: '/p/aero-40-l' },
      evidence: { key: 'redirect_404:/p/aero-40', hits: 12 },
    });
    expect(store.rows[0]!.title).toContain('/p/aero-40');
    expect(store.rows[1]).toMatchObject({
      proposed: { imageId: 'i1', locale: 'hu', text: 'Aero hátizsák' },
      evidence: { key: 'missing_alt:i1:hu' },
    });
  });

  it('never makes the same opportunity twice', async () => {
    const { store, deps } = setup();
    const r = await materializeRuleRecommendations([redirect(), alt], {
      taken: new Set(['redirect_404:/p/aero-40']),
      deps,
      now: NOW,
    });
    expect(r.created).toBe(1);
    expect(store.rows.map((x) => x.type)).toEqual(['missing_alt_text']);
  });

  it('follows the autopilot: level 3 applies at once, level 0 makes nothing', async () => {
    const on = setup({ seo_meta: 3, alt_text: 3 });
    await materializeRuleRecommendations([redirect(), alt], {
      taken: new Set(),
      deps: on.deps,
      now: NOW,
    });
    expect(on.store.rows.map((x) => x.status)).toEqual(['applied', 'applied']);
    expect(on.applied).toHaveLength(2);

    const off = setup({ seo_meta: 0, alt_text: 0 });
    const r = await materializeRuleRecommendations([redirect(), alt], {
      taken: new Set(),
      deps: off.deps,
      now: NOW,
    });
    expect(r).toEqual({ created: 0, skipped: 2 });
    expect(off.store.rows).toHaveLength(0);
  });
});
