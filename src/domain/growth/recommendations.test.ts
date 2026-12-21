import { describe, expect, it } from 'vitest';
import {
  AUTOPILOT_AREAS,
  MEASURE_AFTER_DAYS,
  RECOMMENDATION_TYPES,
  REC_STATUSES,
  REC_TYPES,
  autoAction,
  canDo,
  defaultAutopilot,
  isFinal,
  isRecType,
  isStale,
  maxAutopilotLevel,
  measureAtFor,
  nextStatus,
  parseAutopilot,
  parseAutopilotForm,
  type AutopilotSettings,
  type RecAction,
} from './recommendations';

describe('lifecycle', () => {
  it('walks new -> approved -> applied -> measured', () => {
    expect(nextStatus('new', 'approve')).toBe('approved');
    expect(nextStatus('approved', 'apply')).toBe('applied');
    expect(nextStatus('applied', 'measure')).toBe('measured');
  });
  it('can be rejected before it is applied, expired only while new', () => {
    expect(nextStatus('new', 'reject')).toBe('rejected');
    expect(nextStatus('approved', 'reject')).toBe('rejected');
    expect(nextStatus('new', 'expire')).toBe('expired');
    expect(nextStatus('approved', 'expire')).toBeNull();
    expect(nextStatus('applied', 'reject')).toBeNull();
  });
  it('an applied or measured change can be undone', () => {
    expect(nextStatus('applied', 'revert')).toBe('reverted');
    expect(nextStatus('measured', 'revert')).toBe('reverted');
    expect(nextStatus('new', 'revert')).toBeNull();
    expect(nextStatus('rejected', 'revert')).toBeNull();
  });
  it('nothing is applied without approval, and nothing happens twice', () => {
    expect(canDo('new', 'apply')).toBe(false);
    expect(canDo('applied', 'apply')).toBe(false);
    expect(canDo('applied', 'approve')).toBe(false);
  });
  it('rejected, reverted and expired are final; no action leaves them', () => {
    const actions: RecAction[] = ['approve', 'apply', 'reject', 'measure', 'revert', 'expire'];
    for (const s of ['rejected', 'reverted', 'expired'] as const) {
      expect(isFinal(s)).toBe(true);
      for (const a of actions) expect(canDo(s, a)).toBe(false);
    }
    expect(REC_STATUSES.filter(isFinal)).toEqual(['rejected', 'reverted', 'expired']);
  });
  it('measures 28 days after applying; new suggestions go stale after 30 days', () => {
    expect(MEASURE_AFTER_DAYS).toBe(28);
    expect(measureAtFor(new Date('2026-12-01T10:00:00Z')).toISOString()).toBe(
      '2026-12-29T10:00:00.000Z',
    );
    const created = new Date('2026-11-01T00:00:00Z');
    expect(isStale(created, new Date('2026-11-30T00:00:00Z'))).toBe(false);
    expect(isStale(created, new Date('2026-12-02T00:00:00Z'))).toBe(true);
  });
});

describe('type registry', () => {
  it('knows its own types', () => {
    expect(isRecType('meta_rewrite')).toBe(true);
    expect(isRecType('toString')).toBe(false);
    expect(isRecType(undefined)).toBe(false);
  });
  it('only low-risk types can ever be applied automatically, and exactly the four of the spec', () => {
    const auto = REC_TYPES.filter((t) => RECOMMENDATION_TYPES[t].autoApply);
    expect(auto.sort()).toEqual(
      ['missing_alt_text', 'missing_meta_description', 'redirect_404', 'translation_draft'].sort(),
    );
    for (const t of auto) expect(RECOMMENDATION_TYPES[t].risk).toBe('low');
  });
  it('e-mail, social, ads, price, discount and legal types are high risk and never automatic', () => {
    for (const t of [
      'email_campaign',
      'social_post',
      'ad_campaign',
      'price_change',
      'discount',
      'legal_page',
    ] as const) {
      expect(RECOMMENDATION_TYPES[t].risk).toBe('high');
      expect(RECOMMENDATION_TYPES[t].autoApply).toBe(false);
    }
  });
  it('price, discount and legal text have no autopilot area at all', () => {
    for (const t of ['price_change', 'discount', 'legal_page'] as const)
      expect(RECOMMENDATION_TYPES[t].autopilot).toBeNull();
  });
});

describe('autopilot levels', () => {
  it('level 3 exists only where a low-risk auto type lives; e-mail, social and ads stop at 2', () => {
    expect(maxAutopilotLevel('seo_meta')).toBe(3);
    expect(maxAutopilotLevel('alt_text')).toBe(3);
    expect(maxAutopilotLevel('translation')).toBe(3);
    expect(maxAutopilotLevel('category_text')).toBe(2);
    expect(maxAutopilotLevel('email')).toBe(2);
    expect(maxAutopilotLevel('social')).toBe(2);
    expect(maxAutopilotLevel('ads')).toBe(2);
  });
  it('everything defaults to level 1 (suggestions only)', () => {
    expect(Object.values(defaultAutopilot())).toEqual(AUTOPILOT_AREAS.map(() => 1));
  });
  it('the form REFUSES level 3 for e-mail, social, ads and category text', () => {
    const f = Object.fromEntries(AUTOPILOT_AREAS.map((a) => [a, '3']));
    const r = parseAutopilotForm(f);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.errors).toEqual({
        category_text: 'level_not_allowed',
        email: 'level_not_allowed',
        social: 'level_not_allowed',
        ads: 'level_not_allowed',
      });
  });
  it('the form accepts level 3 where it is allowed, and rejects junk', () => {
    const ok = parseAutopilotForm({
      seo_meta: '3',
      alt_text: '3',
      translation: '2',
      category_text: '2',
      email: '1',
      social: '0',
      ads: '1',
    });
    expect(ok).toEqual({
      ok: true,
      value: {
        seo_meta: 3,
        alt_text: 3,
        translation: 2,
        category_text: 2,
        email: 1,
        social: 0,
        ads: 1,
      },
    });
    const bad = parseAutopilotForm({ ...defaultAutopilot(), seo_meta: 'x' } as unknown as Record<
      string,
      string
    >);
    expect(bad.ok).toBe(false);
    expect(parseAutopilotForm({}).ok).toBe(false);
  });
  it('stored settings above the maximum are clamped, junk falls back to 1', () => {
    expect(parseAutopilot({ email: 3, seo_meta: 3, ads: 'x', social: 7 })).toMatchObject({
      email: 2,
      seo_meta: 3,
      ads: 1,
      social: 1,
    });
    expect(parseAutopilot(null)).toEqual(defaultAutopilot());
    expect(parseAutopilot('x')).toEqual(defaultAutopilot());
  });
  const at = (over: Partial<AutopilotSettings>): AutopilotSettings => ({
    ...defaultAutopilot(),
    ...over,
  });
  it('level 3 applies a low-risk type automatically', () => {
    expect(autoAction(at({ seo_meta: 3 }), 'missing_meta_description')).toBe('auto_apply');
    expect(autoAction(at({ seo_meta: 3 }), 'redirect_404')).toBe('auto_apply');
    expect(autoAction(at({ alt_text: 3 }), 'missing_alt_text')).toBe('auto_apply');
    expect(autoAction(at({ translation: 3 }), 'translation_draft')).toBe('auto_apply');
  });
  it('level 3 does NOT auto-apply a medium-risk type of the same area; it stays a draft', () => {
    expect(autoAction(at({ seo_meta: 3 }), 'meta_rewrite')).toBe('draft');
    expect(autoAction(at({ seo_meta: 3 }), 'internal_link')).toBe('draft');
  });
  it('e-mail, social and ads are never automatic, even with a tampered level 3 in the settings', () => {
    const tampered = { ...defaultAutopilot(), email: 3, social: 3, ads: 3 } as AutopilotSettings;
    expect(autoAction(tampered, 'email_campaign')).toBe('draft');
    expect(autoAction(tampered, 'social_post')).toBe('draft');
    expect(autoAction(tampered, 'ad_campaign')).toBe('draft');
  });
  it('price, discount and legal pages are only ever suggestions', () => {
    const max = Object.fromEntries(AUTOPILOT_AREAS.map((a) => [a, 3])) as AutopilotSettings;
    for (const t of ['price_change', 'discount', 'legal_page'] as const)
      expect(autoAction(max, t)).toBe('suggest');
  });
  it('level 0 is off, 1 suggests, 2 drafts', () => {
    expect(autoAction(at({ seo_meta: 0 }), 'meta_rewrite')).toBe('off');
    expect(autoAction(at({ seo_meta: 1 }), 'meta_rewrite')).toBe('suggest');
    expect(autoAction(at({ seo_meta: 2 }), 'meta_rewrite')).toBe('draft');
    expect(autoAction(at({ seo_meta: 2 }), 'missing_meta_description')).toBe('draft');
  });
});
