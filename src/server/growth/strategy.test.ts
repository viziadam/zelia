import { describe, expect, it } from 'vitest';
import { defaultVoice } from '@/domain/growth/brand-voice';
import type { CampaignSpec, ContentIdea } from '@/domain/growth/strategy';
import { testDeps } from '@/server/ai/test-support';
import type { StrategyInput } from '@/server/ai/prompts/strategy-plan.v1';
import {
  approvePlan,
  generatePlan,
  rejectPlan,
  savePlanEdits,
  type PlanRow,
  type PlanStore,
  type StrategyDeps,
} from './strategy';

const NOW = new Date('2027-02-25T10:00:00Z');

function memoryStore(): PlanStore & { rows: PlanRow[] } {
  const rows: PlanRow[] = [];
  return {
    rows,
    async create(r) {
      const row: PlanRow = {
        id: `p${rows.length + 1}`,
        status: 'draft',
        approvedBy: null,
        approvedAt: null,
        ...r,
      };
      rows.push(row);
      return row;
    },
    async get(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
  };
}

function harness() {
  const store = memoryStore();
  const ai = testDeps();
  const created: { campaigns: CampaignSpec[]; ideas: ContentIdea[]; planId: string }[] = [];
  const seen: StrategyInput[] = [];
  const deps: StrategyDeps = {
    now: () => NOW,
    store,
    inputs: async (month, offer, budgetHintRon) => {
      const i: StrategyInput = {
        month,
        previous: {
          month: '2027-02',
          orders: 42,
          revenueRon: 18_500,
          averageOrderRon: 440,
          byChannel: [{ channel: 'email', orders: 10, revenueRon: 4_400 }],
          campaigns: [],
        },
        catalogue: { activeProducts: 300, outOfStock: 12, lowStock: 8, marginPercent: 45 },
        events: [{ date: '2027-03-08', name: 'Ziua Femeii' }],
        offer,
        budgetHintRon,
      };
      seen.push(i);
      return i;
    },
    breakDown: async (planId, campaigns, ideas) => {
      created.push({ planId, campaigns, ideas });
      return { campaignIds: campaigns.map((_, i) => `c${i}`), ideaCount: ideas.length };
    },
    ai,
    promptContext: async () => ({
      voice: defaultVoice('hu'),
      glossary: [],
      glossaryLocales: ['hu'],
      examples: [],
    }),
  };
  return { deps, store, ai, created, seen };
}

describe('generating the plan', () => {
  it('asks the AI once, stores a valid draft and sends the aggregated figures only', async () => {
    const h = harness();
    const r = await generatePlan(
      { month: '2027-03', offer: 'Spring luggage', budgetHintRon: 800 },
      h.deps,
    );
    expect(r).toMatchObject({ status: 'ok', issues: [] });
    expect(h.store.rows).toHaveLength(1);
    const row = h.store.rows[0]!;
    expect(row.status).toBe('draft');
    expect(row.plan.goals.length).toBeGreaterThanOrEqual(2);
    expect(row.plan.campaigns.length).toBeGreaterThanOrEqual(4);
    expect(row.aiJobId).toBeTruthy();
    expect(h.ai.provider.calls).toHaveLength(1);
    // no personal data in what the model saw
    const prompt = String((h.ai.provider.calls[0] as { user: string }).user);
    expect(prompt).not.toMatch(/@|firstName|street/i);
    expect(prompt).toContain('2027-03');
    expect(prompt).toContain('Spring luggage');
    expect(h.created).toHaveLength(0); // nothing is created before approval
  });
  it('reports a skipped AI instead of storing anything', async () => {
    const h = harness();
    h.ai.settings.budgetMicro = 0;
    const r = await generatePlan({ month: '2027-03', offer: '', budgetHintRon: 0 }, h.deps);
    expect(r.status).toBe('budget');
    expect(h.store.rows).toHaveLength(0);
  });
});

describe('plan → campaigns → content ideas', () => {
  it('breaks an approved plan down once and records who approved it', async () => {
    const h = harness();
    const g = await generatePlan({ month: '2027-03', offer: '', budgetHintRon: 0 }, h.deps);
    if (g.status !== 'ok') throw new Error('no plan');
    const r = await approvePlan({ id: g.id, adminId: 'owner1' }, h.deps);
    expect(r.ok).toBe(true);
    expect(h.created).toHaveLength(1);
    const { campaigns, ideas } = h.created[0]!;
    expect(campaigns.length).toBe(h.store.rows[0]!.plan.campaigns.length);
    expect(campaigns.every((c) => c.utmCampaign.endsWith('-2027-03'))).toBe(true);
    expect(campaigns.every((c) => c.startAt >= '2027-03-01' && c.endAt <= '2027-03-31')).toBe(true);
    expect(ideas.length).toBeGreaterThan(campaigns.length - 1);
    expect(h.store.rows[0]).toMatchObject({ status: 'approved', approvedBy: 'owner1' });
    // a second approval does nothing
    expect(await approvePlan({ id: g.id, adminId: 'owner1' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
    expect(h.created).toHaveLength(1);
  });
  it('an edited plan breaks down as edited: dropped ideas never become campaigns', async () => {
    const h = harness();
    const g = await generatePlan({ month: '2027-03', offer: '', budgetHintRon: 0 }, h.deps);
    if (g.status !== 'ok') throw new Error('no plan');
    const plan = h.store.rows[0]!.plan;
    const edits = plan.campaigns.map((c, i) => ({
      include: i !== 0,
      name: i === 1 ? 'Renamed campaign' : c.name,
      startAt: c.startAt,
      endAt: c.endAt,
      budgetRon: String(c.budgetRon),
    }));
    const e = await savePlanEdits({ id: g.id, edits, budgetRon: '900' }, h.deps);
    expect(e).toMatchObject({ ok: true });
    await approvePlan({ id: g.id, adminId: 'o' }, h.deps);
    const names = h.created[0]!.campaigns.map((c) => c.name);
    expect(names).toContain('Renamed campaign');
    expect(names).not.toContain(plan.campaigns[0]!.name);
  });
  it('refuses to approve a plan that broke the rules (too few ideas left)', async () => {
    const h = harness();
    const g = await generatePlan({ month: '2027-03', offer: '', budgetHintRon: 0 }, h.deps);
    if (g.status !== 'ok') throw new Error('no plan');
    const plan = h.store.rows[0]!.plan;
    const edits = plan.campaigns.map((c, i) => ({
      include: i < 2,
      name: c.name,
      startAt: c.startAt,
      endAt: c.endAt,
      budgetRon: String(c.budgetRon),
    }));
    const e = await savePlanEdits({ id: g.id, edits, budgetRon: '' }, h.deps);
    expect(e).toMatchObject({ ok: true, issues: ['campaigns_count'] });
    expect(await approvePlan({ id: g.id, adminId: 'o' }, h.deps)).toEqual({
      ok: false,
      code: 'invalid',
    });
    expect(h.created).toHaveLength(0);
    expect(h.store.rows[0]!.status).toBe('draft');
  });
  it('rejects bad typed values without touching the plan', async () => {
    const h = harness();
    const g = await generatePlan({ month: '2027-03', offer: '', budgetHintRon: 0 }, h.deps);
    if (g.status !== 'ok') throw new Error('no plan');
    const before = JSON.stringify(h.store.rows[0]!.plan);
    const edits = h.store.rows[0]!.plan.campaigns.map((c) => ({
      include: true,
      name: c.name,
      startAt: c.startAt,
      endAt: c.endAt,
      budgetRon: 'x',
    }));
    const e = await savePlanEdits({ id: g.id, edits, budgetRon: '' }, h.deps);
    expect(e.ok).toBe(false);
    expect(JSON.stringify(h.store.rows[0]!.plan)).toBe(before);
  });
  it('a rejected plan stays closed', async () => {
    const h = harness();
    const g = await generatePlan({ month: '2027-03', offer: '', budgetHintRon: 0 }, h.deps);
    if (g.status !== 'ok') throw new Error('no plan');
    expect(await rejectPlan(g.id, h.deps)).toEqual({ ok: true });
    expect(await approvePlan({ id: g.id, adminId: 'o' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
    expect(await savePlanEdits({ id: g.id, edits: [], budgetRon: '' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
  });
});
