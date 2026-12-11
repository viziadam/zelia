import { describe, expect, it } from 'vitest';
import { normalizeSearchText, parseSearchInput, rankByRelevance } from './search';

describe('normalizeSearchText', () => {
  it('strips accents, including Romanian comma-below and cedilla forms', () => {
    expect(normalizeSearchText('Geantă ȘȚ şţ ÎÂ')).toBe('geanta st st ia');
  });
  it('lowercases and collapses punctuation and whitespace', () => {
    expect(normalizeSearchText('  Troler,   cabină!!  ')).toBe('troler cabina');
  });
  it('handles Hungarian double-acute letters', () => {
    expect(normalizeSearchText('Hátizsák Őrült')).toBe('hatizsak orult');
  });
});

describe('parseSearchInput', () => {
  it('returns tokens and the normalized text', () => {
    expect(parseSearchInput('Geantă  de umăr')).toEqual({
      text: 'geanta de umar',
      tokens: ['geanta', 'de', 'umar'],
    });
  });
  it('limits the number and length of tokens', () => {
    const p = parseSearchInput('a1 b2 c3 d4 e5 f6 g7 h8 ' + 'x'.repeat(100));
    expect(p.tokens).toHaveLength(6);
    expect(parseSearchInput('x'.repeat(100)).tokens[0]).toHaveLength(30);
  });
  it('is empty for blank or symbol-only input', () => {
    expect(parseSearchInput('   ').tokens).toEqual([]);
    expect(parseSearchInput('%_\\').tokens).toEqual([]);
  });
  it('ignores one-letter tokens unless they are the only ones', () => {
    expect(parseSearchInput('a troler').tokens).toEqual(['troler']);
    expect(parseSearchInput('a').tokens).toEqual(['a']);
  });
});

describe('rankByRelevance', () => {
  const c = (id: string, score: number, groupId: string | null = null, available = 5) => ({
    id,
    groupId,
    score,
    name: id,
    available,
    publishedAt: 0,
  });
  it('orders by score, best first', () => {
    expect(rankByRelevance([c('a', 1), c('b', 3), c('c', 2)]).map((x) => x.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });
  it('keeps only the best variant of a group', () => {
    const out = rankByRelevance([c('v1', 1, 'g'), c('v2', 4, 'g'), c('x', 2)]);
    expect(out.map((x) => x.id)).toEqual(['v2', 'x']);
  });
  it('prefers available items on equal score', () => {
    expect(rankByRelevance([c('sold', 2, null, 0), c('ok', 2)]).map((x) => x.id)).toEqual([
      'ok',
      'sold',
    ]);
  });
});
