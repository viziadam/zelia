import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CTR_CURVE,
  cannibalization,
  ctrGap,
  expectedCtr,
  learnCtrCurve,
  missingAlt,
  missingTranslation,
  nearFirstPage,
  rankOpportunities,
  redirect404,
  suggestRedirect,
  weakMeta,
  withoutKeys,
  type Opportunity,
  type PageFact,
  type QueryAgg,
} from './opportunities';

const row = (over: Partial<QueryAgg> = {}): QueryAgg => ({
  page: '/ro/p/rucsac-aero',
  query: 'rucsac impermeabil',
  locale: 'ro',
  clicks: 2,
  impressions: 400,
  position: 300,
  ...over,
});

describe('CTR curve', () => {
  it('starts from the default table and clamps the position', () => {
    expect(expectedCtr(DEFAULT_CTR_CURVE, 100)).toBe(2850);
    expect(expectedCtr(DEFAULT_CTR_CURVE, 349)).toBe(1100); // rounds to 3
    expect(expectedCtr(DEFAULT_CTR_CURVE, 20)).toBe(2850); // below 1 -> 1
    expect(expectedCtr(DEFAULT_CTR_CURVE, 9900)).toBe(50); // beyond 20 -> 20
  });
  it('is the default without data and follows the shop when a position has a lot of data', () => {
    expect(learnCtrCurve([])).toEqual([...DEFAULT_CTR_CURVE]);
    // position 3: 100000 impressions at 2% -> the learned rate is close to 2%, not the 11% default
    const learned = learnCtrCurve([{ clicks: 2000, impressions: 100000, position: 300 }]);
    expect(learned[2]).toBeGreaterThan(190);
    expect(learned[2]).toBeLessThan(260);
    expect(learned[0]).toBe(2850); // other positions keep the default
  });
  it('barely moves on a handful of impressions', () => {
    const learned = learnCtrCurve([{ clicks: 0, impressions: 20, position: 300 }]);
    expect(learned[2]).toBeGreaterThan(1000);
  });
});

describe('ctrGap', () => {
  const curve = DEFAULT_CTR_CURVE;
  it('flags a page whose CTR is far below the expected one for its position', () => {
    const [o] = ctrGap([row()], curve);
    // 400 impressions, 2 clicks = 0.5% at position 3 (expected 11%): about 42 clicks lost
    expect(o).toMatchObject({
      key: 'ctr_gap:/ro/p/rucsac-aero',
      rule: 'ctr_gap',
      types: ['meta_rewrite'],
      locale: 'ro',
      score: 42,
      evidence: { query: 'rucsac impermeabil', ctr: 50, expectedCtr: 1100, impressions: 400 },
    });
  });
  it('ignores a healthy CTR, thin data and results far behind', () => {
    expect(ctrGap([row({ clicks: 40 })], curve)).toEqual([]); // 10% vs 11%
    expect(ctrGap([row({ impressions: 99, clicks: 0 })], curve)).toEqual([]);
    expect(ctrGap([row({ position: 1600 })], curve)).toEqual([]);
  });
  it('uses the 60% line: just under flags, just over does not', () => {
    // expected 1100; 60% = 660 -> 6.6% is the line (26.4 clicks of 400)
    expect(ctrGap([row({ clicks: 26 })], curve)).toHaveLength(1); // 6.5%
    expect(ctrGap([row({ clicks: 27 })], curve)).toHaveLength(0); // 6.75%
  });
  it('keeps one opportunity per page: the query that loses the most', () => {
    const list = ctrGap(
      [
        row({ query: 'a', impressions: 200, clicks: 0 }),
        row({ query: 'b', impressions: 900, clicks: 0 }),
      ],
      curve,
    );
    expect(list).toHaveLength(1);
    expect(list[0]!.evidence.query).toBe('b');
  });
});

describe('nearFirstPage', () => {
  const curve = DEFAULT_CTR_CURVE;
  it('lists the queries standing at position 5-20 with demand, one opportunity per page', () => {
    const list = nearFirstPage(
      [
        row({ query: 'geanta laptop', position: 800, impressions: 300, clicks: 1 }),
        row({ query: 'geanta laptop 15', position: 1250, impressions: 120, clicks: 0 }),
        row({ query: 'x', position: 300, impressions: 900 }), // already top 3
        row({ query: 'y', position: 900, impressions: 10 }), // no demand
      ],
      curve,
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      key: 'near_first_page:/ro/p/rucsac-aero',
      types: ['category_text', 'internal_link'],
      evidence: { queries: ['geanta laptop', 'geanta laptop 15'], impressions: 420, position: 800 },
    });
    expect(list[0]!.score).toBeGreaterThan(0);
  });
  it('treats position 5.00 and 20.00 as inside, 4.99 and 20.01 as outside', () => {
    const at = (position: number) =>
      nearFirstPage([row({ position, impressions: 60 })], curve).length;
    expect([at(500), at(2000), at(499), at(2001)]).toEqual([1, 1, 0, 0]);
  });
});

describe('cannibalization', () => {
  it('finds a query that several own URLs of one language compete for', () => {
    const [o] = cannibalization([
      row({ page: '/ro/trolere', query: 'troler cabina', impressions: 500 }),
      row({ page: '/ro/p/troler-s', query: 'troler cabina', impressions: 200 }),
      row({ page: '/ro/p/troler-m', query: 'troler cabina', impressions: 100 }),
    ]);
    expect(o).toMatchObject({
      key: 'cannibalization:ro:troler cabina',
      url: '/ro/trolere',
      score: 9, // (200 + 100) * 3%
      evidence: {
        query: 'troler cabina',
        urls: ['/ro/trolere', '/ro/p/troler-s', '/ro/p/troler-m'],
        impressions: 800,
      },
    });
  });
  it('does not mix languages, counts one URL once, and ignores thin rows', () => {
    expect(
      cannibalization([
        row({ page: '/ro/a', query: 'q', impressions: 100 }),
        row({ page: '/hu/a', query: 'q', impressions: 100, locale: 'hu' }),
      ]),
    ).toEqual([]);
    expect(
      cannibalization([
        row({ page: '/ro/a', query: 'q', impressions: 100 }),
        row({ page: '/ro/a', query: 'q', impressions: 100 }),
      ]),
    ).toEqual([]);
    expect(
      cannibalization([
        row({ page: '/ro/a', query: 'q', impressions: 100 }),
        row({ page: '/ro/b', query: 'q', impressions: 19 }),
      ]),
    ).toEqual([]);
  });
});

describe('weakMeta', () => {
  const page = (over: Partial<PageFact> = {}): PageFact => ({
    url: '/ro/p/a',
    locale: 'ro',
    kind: 'product',
    id: 'p1',
    seoTitle: null,
    seoDescription: 'x'.repeat(140),
    impressions: 0,
    ...over,
  });
  it('flags a missing description as the missing_meta_description type', () => {
    const [o] = weakMeta([page({ seoDescription: '  ', impressions: 500 })]);
    expect(o).toMatchObject({
      key: 'weak_meta:/ro/p/a',
      types: ['missing_meta_description'],
      score: 10,
      evidence: { problems: ['description_missing'], kind: 'product', id: 'p1' },
    });
  });
  it('flags a short or long description and a long title as a rewrite', () => {
    expect(weakMeta([page({ seoDescription: 'x'.repeat(119) })])[0]!.evidence.problems).toEqual([
      'description_short',
    ]);
    expect(weakMeta([page({ seoDescription: 'x'.repeat(161) })])[0]!.evidence.problems).toEqual([
      'description_long',
    ]);
    const long = weakMeta([page({ seoTitle: 'y'.repeat(61) })])[0]!;
    expect(long.types).toEqual(['meta_rewrite']);
    expect(long.evidence.problems).toEqual(['title_long']);
  });
  it('leaves a 120-160 character description and a title of up to 60 alone', () => {
    expect(
      weakMeta([
        page({ seoDescription: 'x'.repeat(120) }),
        page({ seoDescription: 'x'.repeat(160), seoTitle: 'y'.repeat(60) }),
      ]),
    ).toEqual([]);
  });
});

describe('missingTranslation and missingAlt', () => {
  it('reports a missing language of a page that has traffic', () => {
    const list = missingTranslation([
      { kind: 'product', id: 'p1', url: '/ro/p/a', missing: 'hu', impressions: 300 },
      { kind: 'product', id: 'p2', url: '/ro/p/b', missing: 'en', impressions: 29 },
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      key: 'missing_translation:product:p1:hu',
      types: ['translation_draft'],
      locale: 'hu',
      score: 9,
    });
  });
  it('lists images without alt text per language', () => {
    const [o] = missingAlt([
      {
        imageId: 'i1',
        productId: 'p1',
        productName: 'Rucsac Aero',
        locale: 'ro',
        url: '/ro/p/a',
        impressions: 1000,
      },
    ]);
    expect(o).toMatchObject({
      key: 'missing_alt:i1:ro',
      types: ['missing_alt_text'],
      score: 10,
      evidence: { imageId: 'i1', productId: 'p1', productName: 'Rucsac Aero' },
    });
  });
});

describe('redirect candidates', () => {
  const known = ['/p/rucsac-aero-40-l', '/p/troler-s', '/hu/p/rucsac-aero-40-l', '/ro/geanti'];
  it('picks the closest live path of the same language', () => {
    expect(suggestRedirect('/p/rucsac-aero-40', known)).toEqual({
      to: '/p/rucsac-aero-40-l',
      similarity: 100,
    });
  });
  it('returns nothing when nothing is close, or the language differs', () => {
    expect(suggestRedirect('/p/valiza-xyz', known)).toBeNull();
    expect(suggestRedirect('/en/p/rucsac-aero-40', known)).toBeNull();
    expect(suggestRedirect('/', known)).toBeNull();
    expect(suggestRedirect('/hu/p/rucsac-aero-40', known)).toEqual({
      to: '/hu/p/rucsac-aero-40-l',
      similarity: 100,
    });
    expect(suggestRedirect('/p/rucsac-aero', known)).toEqual({
      to: '/p/rucsac-aero-40-l',
      similarity: 67,
    });
  });
  it('only lists addresses hit often enough and with a candidate', () => {
    const list = redirect404(
      [
        { path: '/p/rucsac-aero-40', hits: 12 },
        { path: '/p/rucsac-aero-41', hits: 2 },
        { path: '/p/valiza-xyz', hits: 50 },
      ],
      known,
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      key: 'redirect_404:/p/rucsac-aero-40',
      types: ['redirect_404'],
      score: 12,
      evidence: { candidate: '/p/rucsac-aero-40-l', similarity: 100 },
    });
  });
});

describe('ranking', () => {
  it('orders by estimated gain, then key, lists a key once and honours the limit', () => {
    const o = (key: string, score: number): Opportunity => ({
      key,
      rule: 'ctr_gap',
      types: [],
      locale: null,
      url: null,
      score,
      evidence: {},
    });
    const list = rankOpportunities([o('b', 5), o('a', 5), o('c', 9), o('a', 1)], 3);
    expect(list.map((x) => x.key)).toEqual(['c', 'a', 'b']);
    expect(rankOpportunities([o('b', 5), o('a', 5)], 1).map((x) => x.key)).toEqual(['a']);
  });
  it('drops what was proposed before', () => {
    const o: Opportunity = {
      key: 'k',
      rule: 'ctr_gap',
      types: [],
      locale: null,
      url: null,
      score: 1,
      evidence: {},
    };
    expect(withoutKeys([o], new Set(['k']))).toEqual([]);
    expect(withoutKeys([o], new Set())).toHaveLength(1);
  });
});
