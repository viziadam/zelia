import { describe, expect, it, vi } from 'vitest';
import {
  AUTOPILOT_AREAS,
  defaultAutopilot,
  type AutopilotSettings,
} from '@/domain/growth/recommendations';
import type { AuditInput } from '@/server/audit';
import type { Applier } from './recommendation-appliers';
import { memoryStore } from './rec-test-support';
import {
  AUTOPILOT_ACTOR,
  applyApproved,
  approveAllLowRisk,
  approveRecommendation,
  createRecommendation,
  rejectRecommendation,
  revertRecommendation,
  type RecDeps,
} from './recommendations';

/** A fake applier over one in-memory "live value". */
function fakeApplier(live: { value: string | null }, over: Partial<Applier> = {}): Applier {
  return {
    editable: true,
    async apply(proposed) {
      const text = (proposed as { text: string }).text;
      const before = live.value;
      live.value = text;
      return { before: { value: before }, applied: { value: text } };
    },
    async revert(before, applied) {
      if (live.value !== (applied as { value: string }).value) return 'changed_since';
      live.value = (before as { value: string | null }).value;
      return 'ok';
    },
    ...over,
  };
}

const setup = (levels: Partial<AutopilotSettings> = {}, appliers: Record<string, Applier> = {}) => {
  const live = { value: 'old text' as string | null };
  const audits: AuditInput[] = [];
  const store = memoryStore();
  const deps: RecDeps = {
    store,
    applierFor: (t) =>
      appliers[t] ??
      (t === 'missing_meta_description' || t === 'meta_rewrite' ? fakeApplier(live) : null),
    autopilot: async () => ({ ...defaultAutopilot(), ...levels }),
    audit: async (a) => void audits.push(a),
  };
  return { live, audits, store, deps };
};

const meta = { kind: 'product', id: 'p1', locale: 'ro', field: 'seoDescription', text: 'New text' };
const NOW = new Date('2026-12-10T12:00:00Z');

describe('createRecommendation', () => {
  it('lands in the inbox as new, with area and risk from the type registry', async () => {
    const { deps, store, live } = setup();
    const rec = await createRecommendation(
      { type: 'missing_meta_description', title: 'Meta missing', proposed: meta },
      NOW,
      deps,
    );
    expect(rec).toMatchObject({
      status: 'new',
      area: 'seo',
      risk: 'low',
      type: 'missing_meta_description',
    });
    expect(store.rows).toHaveLength(1);
    expect(live.value).toBe('old text');
  });

  it('level 3 applies a low-risk type at once as the autopilot, saves `before` and schedules the measurement', async () => {
    const { deps, live, audits } = setup({ seo_meta: 3 });
    const rec = await createRecommendation(
      { type: 'missing_meta_description', title: 'x', proposed: meta },
      NOW,
      deps,
    );
    expect(live.value).toBe('New text');
    expect(rec).toMatchObject({
      status: 'applied',
      decidedBy: AUTOPILOT_ACTOR,
      before: { value: 'old text' },
    });
    expect(rec!.appliedAt).toEqual(NOW);
    expect(rec!.measureAt!.toISOString()).toBe('2027-01-07T12:00:00.000Z');
    expect(audits.map((a) => a.action)).toEqual(['recommendation.auto_apply']);
    expect(audits[0]!.adminUserId).toBeNull();
  });

  it('level 3 does not auto-apply a medium-risk type of the same area', async () => {
    const { deps, live } = setup({ seo_meta: 3 });
    const rec = await createRecommendation(
      { type: 'meta_rewrite', title: 'x', proposed: meta },
      NOW,
      deps,
    );
    expect(rec!.status).toBe('new');
    expect(live.value).toBe('old text');
  });

  it('level 1 and 2 only suggest', async () => {
    for (const level of [1, 2] as const) {
      const { deps, live } = setup({ seo_meta: level });
      const rec = await createRecommendation(
        { type: 'missing_meta_description', title: 'x', proposed: meta },
        NOW,
        deps,
      );
      expect(rec!.status).toBe('new');
      expect(live.value).toBe('old text');
    }
  });

  it('level 0 switches the area off: nothing is created', async () => {
    const { deps, store } = setup({ seo_meta: 0 });
    expect(
      await createRecommendation({ type: 'meta_rewrite', title: 'x', proposed: meta }, NOW, deps),
    ).toBeNull();
    expect(store.rows).toHaveLength(0);
  });

  it('e-mail, social, ads, price, discount and legal recommendations are NEVER applied, even at a tampered level 3', async () => {
    const tampered = Object.fromEntries(AUTOPILOT_AREAS.map((a) => [a, 3])) as AutopilotSettings;
    const apply = vi.fn();
    const everything: Applier = { editable: true, apply, revert: vi.fn() };
    const { deps, store } = setup(tampered, {
      email_campaign: everything,
      social_post: everything,
      ad_campaign: everything,
      price_change: everything,
      discount: everything,
      legal_page: everything,
    });
    for (const type of [
      'email_campaign',
      'social_post',
      'ad_campaign',
      'price_change',
      'discount',
      'legal_page',
    ] as const) {
      const rec = await createRecommendation(
        { type, title: type, proposed: { text: 'x' } },
        NOW,
        deps,
      );
      expect(rec!.status).toBe('new');
      expect(rec!.risk).toBe('high');
    }
    expect(apply).not.toHaveBeenCalled();
    expect(store.rows.every((r) => r.status === 'new')).toBe(true);
  });

  it('a type without an applier stays new even at level 3', async () => {
    const { deps } = setup({ translation: 3 });
    const rec = await createRecommendation(
      { type: 'translation_draft', title: 'x', proposed: { text: 'y' } },
      NOW,
      deps,
    );
    expect(rec!.status).toBe('new');
  });
});

describe('approve, reject, revert', () => {
  const make = async (levels: Partial<AutopilotSettings> = {}) => {
    const ctx = setup(levels);
    const rec = (await createRecommendation(
      { type: 'meta_rewrite', title: 'x', proposed: meta },
      NOW,
      ctx.deps,
    ))!;
    return { ...ctx, id: rec.id };
  };

  it('approve applies it live, records who and when, and audits', async () => {
    const { deps, live, id, audits } = await make();
    const r = await approveRecommendation(id, 'admin1', {}, NOW, deps);
    expect(r.ok && r.rec).toMatchObject({
      status: 'applied',
      decidedBy: 'admin1',
      before: { value: 'old text' },
      applied: {
        value: 'New text',
        target: { kind: 'product', id: 'p1', locale: 'ro', field: 'seoDescription' },
      },
    });
    expect(live.value).toBe('New text');
    expect(audits.map((a) => a.action)).toEqual(['recommendation.approve', 'recommendation.apply']);
  });

  it('edit and approve applies the edited text', async () => {
    const { deps, live, id } = await make();
    const r = await approveRecommendation(id, 'admin1', { text: '  Edited by owner ' }, NOW, deps);
    expect(r.ok).toBe(true);
    expect(live.value).toBe('Edited by owner');
  });

  it('an empty or too long edit is refused and nothing changes', async () => {
    const { deps, live, id, store } = await make();
    for (const text of ['  ', 'x'.repeat(2001)]) {
      expect(await approveRecommendation(id, 'a', { text }, NOW, deps)).toEqual({
        ok: false,
        error: 'invalid',
      });
    }
    expect(store.rows[0]!.status).toBe('new');
    expect(live.value).toBe('old text');
  });

  it('a type whose proposal is not editable text refuses an edit', async () => {
    const live = { value: null as string | null };
    const ctx = setup({}, { redirect_404: fakeApplier(live, { editable: false }) });
    const rec = (await createRecommendation(
      { type: 'redirect_404', title: 'r', proposed: { fromPath: '/a', toPath: '/b' } },
      NOW,
      ctx.deps,
    ))!;
    expect(await approveRecommendation(rec.id, 'a', { text: 'x' }, NOW, ctx.deps)).toEqual({
      ok: false,
      error: 'invalid',
    });
  });

  it('cannot approve twice or approve a rejected one', async () => {
    const { deps, id } = await make();
    await approveRecommendation(id, 'a', {}, NOW, deps);
    expect(await approveRecommendation(id, 'a', {}, NOW, deps)).toEqual({
      ok: false,
      error: 'not_allowed',
    });
  });

  it('a failing apply leaves the row approved with the error, and can be retried', async () => {
    const live = { value: 'old' as string | null };
    let fail = true;
    const applier = fakeApplier(live, {
      async apply(p) {
        if (fail) {
          const { ApplyError } = await import('./recommendation-appliers');
          throw new ApplyError('target_missing');
        }
        live.value = (p as { text: string }).text;
        return { before: { value: 'old' }, applied: { value: live.value } };
      },
    });
    const ctx = setup({}, { meta_rewrite: applier });
    const rec = (await createRecommendation(
      { type: 'meta_rewrite', title: 'x', proposed: meta },
      NOW,
      ctx.deps,
    ))!;
    expect(await approveRecommendation(rec.id, 'a', {}, NOW, ctx.deps)).toEqual({
      ok: false,
      error: 'target_missing',
    });
    expect(ctx.store.rows[0]!.status).toBe('approved');
    fail = false;
    const retry = await applyApproved(rec.id, 'a', NOW, ctx.deps);
    expect(retry.ok && retry.rec.status).toBe('applied');
  });

  it('reject needs a reason', async () => {
    const { deps, id, store } = await make();
    expect(await rejectRecommendation(id, 'a', '   ', NOW, deps)).toEqual({
      ok: false,
      error: 'reason_required',
    });
    expect(store.rows[0]!.status).toBe('new');
    const r = await rejectRecommendation(id, 'a', ' Not our tone ', NOW, deps);
    expect(r.ok && r.rec).toMatchObject({
      status: 'rejected',
      rejectReason: 'Not our tone',
      decidedBy: 'a',
    });
  });

  it('a rejected suggestion cannot be approved, an applied one cannot be rejected', async () => {
    const a = await make();
    await rejectRecommendation(a.id, 'x', 'no', NOW, a.deps);
    expect((await approveRecommendation(a.id, 'x', {}, NOW, a.deps)).ok).toBe(false);
    const b = await make();
    await approveRecommendation(b.id, 'x', {}, NOW, b.deps);
    expect(await rejectRecommendation(b.id, 'x', 'late', NOW, b.deps)).toEqual({
      ok: false,
      error: 'not_allowed',
    });
  });

  it('undo restores the saved value and marks it reverted', async () => {
    const { deps, live, id, audits } = await make();
    await approveRecommendation(id, 'a', {}, NOW, deps);
    expect(live.value).toBe('New text');
    const r = await revertRecommendation(id, 'a', deps);
    expect(r.ok && r.rec).toMatchObject({ status: 'reverted', measureAt: null });
    expect(live.value).toBe('old text');
    expect(audits.at(-1)!.action).toBe('recommendation.revert');
  });

  it('undo refuses when the live value was changed since: a later human edit is never overwritten', async () => {
    const { deps, live, id, store } = await make();
    await approveRecommendation(id, 'a', {}, NOW, deps);
    live.value = 'Someone edited it';
    expect(await revertRecommendation(id, 'a', deps)).toEqual({
      ok: false,
      error: 'changed_since',
    });
    expect(live.value).toBe('Someone edited it');
    expect(store.rows[0]!.status).toBe('applied');
  });

  it('only applied or measured ones can be undone, and only once', async () => {
    const { deps, id } = await make();
    expect(await revertRecommendation(id, 'a', deps)).toEqual({ ok: false, error: 'not_allowed' });
    await approveRecommendation(id, 'a', {}, NOW, deps);
    expect((await revertRecommendation(id, 'a', deps)).ok).toBe(true);
    expect(await revertRecommendation(id, 'a', deps)).toEqual({ ok: false, error: 'not_allowed' });
  });

  it('an autopilot change can be undone in one click too', async () => {
    const { deps, live, store } = setup({ seo_meta: 3 });
    const rec = (await createRecommendation(
      { type: 'missing_meta_description', title: 'x', proposed: meta },
      NOW,
      deps,
    ))!;
    expect(rec.status).toBe('applied');
    expect((await revertRecommendation(rec.id, 'admin1', deps)).ok).toBe(true);
    expect(live.value).toBe('old text');
    expect(store.rows[0]!.status).toBe('reverted');
  });

  it('unknown ids are reported, not thrown', async () => {
    const { deps } = setup();
    expect(await approveRecommendation('nope', 'a', {}, NOW, deps)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(await rejectRecommendation('nope', 'a', 'r', NOW, deps)).toEqual({
      ok: false,
      error: 'not_found',
    });
    expect(await revertRecommendation('nope', 'a', deps)).toEqual({
      ok: false,
      error: 'not_found',
    });
  });
});

describe('approveAllLowRisk', () => {
  it('approves and applies the open low-risk ones that have an applier, and leaves the rest', async () => {
    const { deps, store, live } = setup();
    await createRecommendation(
      { type: 'missing_meta_description', title: 'a', proposed: meta },
      NOW,
      deps,
    );
    await createRecommendation({ type: 'meta_rewrite', title: 'b', proposed: meta }, NOW, deps); // medium
    await createRecommendation(
      { type: 'translation_draft', title: 'c', proposed: { text: 'x' } },
      NOW,
      deps,
    ); // no applier
    const r = await approveAllLowRisk('admin1', NOW, deps);
    expect(r).toEqual({ approved: 1, failed: 0 });
    expect(store.rows.map((x) => x.status)).toEqual(['applied', 'new', 'new']);
    expect(live.value).toBe('New text');
  });
});

describe('afterApply', () => {
  it('runs once the change is saved, and a failing hook cannot undo it', async () => {
    const { deps, store } = setup();
    const seen: string[] = [];
    deps.afterApply = async (rec) => void seen.push(`${rec.status}:${rec.type}`);
    const rec = (await createRecommendation(
      { type: 'meta_rewrite', title: 't', proposed: meta },
      NOW,
      deps,
    ))!;
    const res = await approveRecommendation(rec.id, 'admin1', {}, NOW, deps);
    expect(res.ok).toBe(true);
    expect(seen).toEqual(['applied:meta_rewrite']);
    expect(store.rows[0]!.status).toBe('applied');

    deps.afterApply = async () => {
      throw new Error('ping failed');
    };
    const second = (await createRecommendation(
      { type: 'meta_rewrite', title: 't2', proposed: meta },
      NOW,
      deps,
    ))!;
    expect((await approveRecommendation(second.id, 'admin1', {}, NOW, deps)).ok).toBe(true);
    expect(store.rows[1]!.status).toBe('applied');
  });

  it('is not called for a change that was not applied', async () => {
    const { deps } = setup();
    const hook = vi.fn(async () => {});
    deps.afterApply = hook;
    const rec = (await createRecommendation(
      { type: 'internal_link', title: 't', proposed: {} },
      NOW,
      deps,
    ))!;
    await approveRecommendation(rec.id, 'admin1', {}, NOW, deps);
    expect(hook).not.toHaveBeenCalled();
  });
});
