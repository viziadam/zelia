import { describe, expect, it } from 'vitest';
import {
  MAX_POPULAR_SEARCHES,
  cleanPopularSearches,
  moreInCategory,
  paragraphs,
  resolveRelated,
} from './internal-links';

const cat = (id: string) => ({ id });

describe('cleanPopularSearches', () => {
  it('splits lines, trims, collapses spaces and drops empty and duplicate lines', () => {
    expect(
      cleanPopularSearches('  troler   cabină \n\n Troler cabină\nrucsac laptop\r\n   '),
    ).toEqual(['troler cabină', 'rucsac laptop']);
  });
  it('accepts an array and drops non-strings', () => {
    expect(cleanPopularSearches(['a', 5, ' b '] as unknown as string[])).toEqual(['a', 'b']);
  });
  it('drops over-long terms and caps the list', () => {
    const many = Array.from({ length: 20 }, (_, i) => `term ${i}`).join('\n');
    expect(cleanPopularSearches(many)).toHaveLength(MAX_POPULAR_SEARCHES);
    expect(cleanPopularSearches('x'.repeat(61))).toEqual([]);
  });
  it('returns an empty list for anything else', () => {
    expect(cleanPopularSearches(undefined)).toEqual([]);
    expect(cleanPopularSearches(null)).toEqual([]);
  });
});

describe('resolveRelated', () => {
  const byId = new Map([cat('a'), cat('b'), cat('c')].map((c) => [c.id, c]));
  it('keeps the chosen order and skips the category itself, missing and repeated ids', () => {
    expect(resolveRelated(['c', 'zzz', 'a', 'c', 'self'], byId, 'self')).toEqual([
      cat('c'),
      cat('a'),
    ]);
  });
  it('is empty for no selection', () => {
    expect(resolveRelated([], byId, 'self')).toEqual([]);
  });
});

describe('moreInCategory', () => {
  it('lists related, then subcategories, then siblings, without the category and without repeats', () => {
    const out = moreInCategory({
      selfId: 'p',
      related: [cat('r1'), cat('s1')],
      children: [cat('c1')],
      siblings: [cat('p'), cat('s1'), cat('s2')],
    });
    expect(out.map((c) => c.id)).toEqual(['r1', 's1', 'c1', 's2']);
  });
  it('is limited (default 6)', () => {
    const siblings = Array.from({ length: 10 }, (_, i) => cat(`s${i}`));
    expect(moreInCategory({ selfId: 'p', related: [], children: [], siblings })).toHaveLength(6);
    expect(
      moreInCategory({ selfId: 'p', related: [], children: [], siblings, limit: 3 }),
    ).toHaveLength(3);
  });
  it('is empty when there is nothing else to link to', () => {
    expect(
      moreInCategory({ selfId: 'p', related: [], children: [], siblings: [cat('p')] }),
    ).toEqual([]);
  });
});

describe('paragraphs', () => {
  it('splits on blank lines and drops empty parts', () => {
    expect(paragraphs('One\ntwo\n\n\n  Three  \n\n')).toEqual(['One\ntwo', 'Three']);
    expect(paragraphs('')).toEqual([]);
    expect(paragraphs(null)).toEqual([]);
  });
});
