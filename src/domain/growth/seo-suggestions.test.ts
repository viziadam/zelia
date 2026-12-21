import { describe, expect, it } from 'vitest';
import type { Opportunity } from './opportunities';
import {
  cleanIdeas,
  metaFieldsFor,
  planDaily,
  renderLearningsBlock,
  tasksFor,
} from './seo-suggestions';

const opp = (rule: Opportunity['rule'], over: Partial<Opportunity> = {}): Opportunity => ({
  key: `${rule}:/x`,
  rule,
  types: [],
  locale: 'ro',
  url: '/x',
  score: 10,
  evidence: {},
  ...over,
});

describe('tasksFor', () => {
  it('maps the rules to AI tasks', () => {
    expect(tasksFor(opp('ctr_gap'), 'product')).toEqual(['meta']);
    expect(tasksFor(opp('weak_meta'), 'category')).toEqual(['meta']);
    expect(tasksFor(opp('near_first_page'), 'category')).toEqual(['category_text', 'ideas']);
    expect(tasksFor(opp('near_first_page'), 'product')).toEqual(['ideas']);
    expect(tasksFor(opp('cannibalization'), 'other')).toEqual(['ideas']);
  });
  it('gives nothing for rules the machine solves alone, or for meta on pages without meta fields', () => {
    expect(tasksFor(opp('redirect_404'), 'other')).toEqual([]);
    expect(tasksFor(opp('missing_alt'), 'product')).toEqual([]);
    expect(tasksFor(opp('missing_translation'), 'product')).toEqual([]);
    expect(tasksFor(opp('ctr_gap'), 'other')).toEqual([]);
  });
});

describe('metaFieldsFor', () => {
  it('rewrites both fields for a CTR gap and only the broken ones for a weak meta', () => {
    expect(metaFieldsFor(opp('ctr_gap'))).toEqual(['seoTitle', 'seoDescription']);
    expect(
      metaFieldsFor(opp('weak_meta', { evidence: { problems: ['description_short'] } })),
    ).toEqual(['seoDescription']);
    expect(metaFieldsFor(opp('weak_meta', { evidence: { problems: ['title_long'] } }))).toEqual([
      'seoTitle',
    ]);
    expect(
      metaFieldsFor(
        opp('weak_meta', { evidence: { problems: ['description_missing', 'title_long'] } }),
      ),
    ).toEqual(['seoDescription', 'seoTitle']);
  });
});

describe('planDaily', () => {
  it('takes the opportunities in order and stops at the limit, counting tasks', () => {
    const list = [
      opp('near_first_page', { key: 'a' }),
      opp('ctr_gap', { key: 'b' }),
      opp('redirect_404', { key: 'c' }),
      opp('cannibalization', { key: 'd' }),
    ];
    const plan = planDaily(list, () => 'category', 3);
    expect(plan.map((p) => `${p.opp.key}:${p.task}`)).toEqual([
      'a:category_text',
      'a:ideas',
      'b:meta',
    ]);
    expect(planDaily(list, () => 'category', 10).map((p) => p.opp.key)).toEqual([
      'a',
      'a',
      'b',
      'd',
    ]);
  });
});

describe('cleanIdeas', () => {
  const offered = new Set(['/a', '/b', '/c', '/d']);
  it('keeps links only to offered own pages, not to itself, once each, at most three', () => {
    const r = cleanIdeas(
      {
        internalLinks: [
          { toUrl: '/a', anchor: 'geanta' },
          { toUrl: '/zzz', anchor: 'invented' },
          { toUrl: '/x', anchor: 'itself' },
          { toUrl: '/a', anchor: 'duplicate' },
          { toUrl: '/b', anchor: '  ' },
          { toUrl: '/c', anchor: 'c' },
          { toUrl: '/d', anchor: 'd' },
        ],
        guideIdea: null,
      },
      '/x',
      offered,
    );
    expect(r.internalLinks.map((l) => l.toUrl)).toEqual(['/a', '/c', '/d']);
  });
  it('needs a title and at least three outline points for a guide idea', () => {
    const g = (title: string, outline: string[]) =>
      cleanIdeas({ internalLinks: [], guideIdea: { title, outline } }, '/x', offered).guideIdea;
    expect(g('Cum alegi', ['a', 'b', 'c'])).toEqual({
      title: 'Cum alegi',
      outline: ['a', 'b', 'c'],
    });
    expect(g('', ['a', 'b', 'c'])).toBeNull();
    expect(g('T', ['a', 'b'])).toBeNull();
    expect(g('T', ['a', ' ', 'b', 'c'])?.outline).toEqual(['a', 'b', 'c']);
  });
});

describe('renderLearningsBlock', () => {
  it('is empty without learnings and lists at most 20', () => {
    expect(renderLearningsBlock([])).toBe('');
    expect(renderLearningsBlock(['  '])).toBe('');
    const block = renderLearningsBlock(Array.from({ length: 25 }, (_, i) => `n${i}`));
    expect(block.split('\n')).toHaveLength(21);
    expect(block).toContain('- n0');
    expect(block).not.toContain('n20');
  });
});
