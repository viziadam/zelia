import { describe, expect, it } from 'vitest';
import { parseCsv } from '../csv';
import {
  AD_LIMITS,
  adTexts,
  adUrl,
  applyEdits,
  baselineNegatives,
  canApproveAd,
  canEditAd,
  canExportAd,
  copyBlocks,
  fitTexts,
  formatKeyword,
  fromLines,
  googleAdsEditorCsv,
  keywordsForCategory,
  mergeNegatives,
  moneyDecimal,
  normalizeKeyword,
  parseIssue,
  parseKeywordLine,
  rejectedIssues,
  validateStructure,
  type MetaStructure,
  type PmaxStructure,
  type SearchStructure,
} from './ads';

const url = (p: 'google' | 'meta') =>
  p === 'google'
    ? 'https://zellia.ro/ro/c?utm_source=google&utm_medium=cpc&utm_campaign=spring'
    : 'https://zellia.ro/ro/c?utm_source=facebook&utm_medium=paid_social&utm_campaign=spring';
const heads = (n: number) => Array.from({ length: n }, (_, i) => `Titlu ${i + 1}`);

const search = (): SearchStructure => ({
  kind: 'google_search',
  campaignName: 'Spring – Search',
  dailyBudgetBani: 5000,
  groups: [
    {
      name: 'Troleri cabină',
      keywords: [
        { text: 'troler cabină', match: 'exact', source: 'catalog' },
        { text: 'troler cabină ieftin', match: 'phrase', source: 'gsc' },
      ],
      headlines: heads(5),
      descriptions: ['Alege modelul potrivit.', 'Livrare în toată România.'],
      finalUrl: url('google'),
    },
  ],
  negatives: ['gratis', 'second hand'],
});

const pmax = (): PmaxStructure => ({
  kind: 'google_pmax',
  campaignName: 'Spring – PMax',
  dailyBudgetBani: 8000,
  businessName: 'Zellia',
  headlines: heads(4),
  longHeadlines: ['Trolere și genți de călătorie pentru fiecare drum'],
  descriptions: ['Genți practice.', 'Livrare în toată România, cu plata la livrare sau cu cardul.'],
  finalUrl: url('google'),
  searchThemes: ['troler cabină'],
});

const meta = (): MetaStructure => ({
  kind: 'meta',
  campaignName: 'Spring – Meta',
  objective: 'sales',
  dailyBudgetBani: 3000,
  audience: { country: 'RO', ageMin: 25, ageMax: 55, language: 'ro' },
  ads: [
    {
      name: 'Ad 1',
      primaryText: 'Un însoțitor de drum pe care îl vei folosi mereu.',
      headline: 'Troler de cabină',
      description: 'Livrare în România',
      cta: 'SHOP_NOW',
      finalUrl: url('meta'),
    },
  ],
});

describe('adUrl', () => {
  it('tags google links as google / cpc and meta links as facebook / paid_social', () => {
    const g = new URL(adUrl('google_search', 'https://zellia.ro/ro', 'spring'));
    expect([g.searchParams.get('utm_source'), g.searchParams.get('utm_medium')]).toEqual([
      'google',
      'cpc',
    ]);
    expect(g.searchParams.get('utm_campaign')).toBe('spring');
    const m = new URL(adUrl('meta', 'https://zellia.ro/ro?x=1', 'spring'));
    expect([m.searchParams.get('utm_source'), m.searchParams.get('utm_medium')]).toEqual([
      'facebook',
      'paid_social',
    ]);
    expect(m.searchParams.get('x')).toBe('1');
  });
  it('leaves something that is not a URL alone', () => {
    expect(adUrl('meta', 'nope', 'x')).toBe('nope');
  });
});

describe('keywords', () => {
  it('normalises and rejects what the platform refuses', () => {
    expect(normalizeKeyword('  Troler   CABINĂ! ')).toBe('troler cabină');
    expect(normalizeKeyword('a,b (c)')).toBe('a b c');
    expect(normalizeKeyword('!!!')).toBeNull();
    expect(normalizeKeyword('x'.repeat(AD_LIMITS.keywordChars + 1))).toBeNull();
    expect(normalizeKeyword('a b c d e f g h i j k')).toBeNull();
  });

  it('builds a category group from the name and the matching Search Console queries', () => {
    const kws = keywordsForCategory({
      categoryName: 'Troleri de cabină',
      locale: 'ro',
      queries: [
        { query: 'troler cabina ieftin', clicks: 3, impressions: 90, position: 8 },
        { query: 'troleri de cabină wizz air', clicks: 5, impressions: 400, position: 4 },
        { query: 'troleri de cabină gratis', clicks: 0, impressions: 900, position: 3 },
        { query: 'geanta dama', clicks: 1, impressions: 800, position: 9 },
        { query: 'troleri cabină rare', clicks: 0, impressions: 3, position: 20 },
        { query: 'Troleri de cabină wizz air', clicks: 1, impressions: 30, position: 5 },
      ],
    });
    expect(kws[0]).toEqual({ text: 'troleri de cabină', match: 'exact', source: 'catalog' });
    expect(kws.slice(1).map((k) => k.text)).toEqual([
      'troleri de cabină wizz air',
      'troler cabina ieftin',
    ]);
    expect(kws.every((k) => k.source === 'catalog' || k.match === 'phrase')).toBe(true);
  });

  it('caps the group', () => {
    const queries = Array.from({ length: 40 }, (_, i) => ({
      query: `troler model ${i}`,
      clicks: 0,
      impressions: 100 + i,
      position: 5,
    }));
    expect(
      keywordsForCategory({ categoryName: 'Troler', queries, locale: 'ro', limit: 5 }),
    ).toHaveLength(5);
  });

  it('formats a keyword by match type', () => {
    expect(formatKeyword({ text: 'a b', match: 'phrase', source: 'gsc' })).toBe('"a b"');
    expect(formatKeyword({ text: 'a b', match: 'exact', source: 'gsc' })).toBe('[a b]');
    expect(formatKeyword({ text: 'a b', match: 'broad', source: 'gsc' })).toBe('a b');
  });
});

describe('negatives', () => {
  it('has a baseline in every language', () => {
    expect(baselineNegatives('ro')).toContain('gratis');
    expect(baselineNegatives('hu')).toContain('ingyen');
    expect(baselineNegatives('en')).toContain('free');
  });
  it('merges without duplicates (accents and case ignored)', () => {
    const m = mergeNegatives('ro', ['GRATIS', 'Reparație', 'pret mic!']);
    expect(m.filter((x) => x === 'gratis')).toHaveLength(1);
    expect(m).toContain('pret mic');
    expect(m.filter((x) => x.startsWith('repara'))).toHaveLength(1);
  });
  it('can take the baseline of all languages', () => {
    const m = mergeNegatives('ro', [], true);
    expect(m).toEqual(expect.arrayContaining(['gratis', 'ingyen', 'free']));
  });
});

describe('fitTexts', () => {
  it('keeps what fits and says why the rest was dropped', () => {
    const r = fitTexts(['A'.repeat(31), 'Ok title', 'ok  TITLE', 'Buy now!', '', 'Fine two'], {
      max: AD_LIMITS.headline,
      maxCount: 15,
      noExclamation: true,
    });
    expect(r.kept).toEqual(['Ok title', 'Fine two']);
    expect(r.rejected.map((x) => x.reason)).toEqual([
      'too_long',
      'duplicate',
      'exclamation',
      'empty',
    ]);
    expect(rejectedIssues(r.rejected).sort()).toEqual([
      'dropped_duplicate:1',
      'dropped_exclamation:1',
      'dropped_too_long:1',
    ]);
  });
  it('counts exactly 30 characters as fitting and caps the count', () => {
    const r = fitTexts(['A'.repeat(30), 'B', 'C'], { max: 30, maxCount: 2 });
    expect(r.kept).toEqual(['A'.repeat(30), 'B']);
    expect(r.rejected).toHaveLength(1);
  });
  it('counts a surrogate pair as one character', () => {
    expect(fitTexts(['😀'.repeat(30)], { max: 30, maxCount: 5 }).kept).toHaveLength(1);
  });
});

describe('validateStructure', () => {
  it('accepts valid proposals of all three platforms', () => {
    expect(validateStructure(search())).toEqual([]);
    expect(validateStructure(pmax())).toEqual([]);
    expect(validateStructure(meta())).toEqual([]);
  });

  it('enforces the RSA limits: headline 30, description 90, counts 3–15 and 2–4', () => {
    const s = search();
    const g = s.groups[0]!;
    g.headlines = ['A'.repeat(31), 'B', 'C'];
    g.descriptions = ['D'.repeat(91), 'E'];
    expect(validateStructure(s)).toEqual(['g1.headlines_long:1', 'g1.descriptions_long:1']);
    g.headlines = ['A', 'B'];
    g.descriptions = ['x'];
    expect(validateStructure(s)).toEqual(['g1.headlines_min:2/3', 'g1.descriptions_min:1/2']);
    g.headlines = heads(16);
    g.descriptions = ['a', 'b', 'c', 'd', 'e'];
    expect(validateStructure(s)).toEqual(['g1.headlines_max:16/15', 'g1.descriptions_max:5/4']);
  });

  it('allows exactly 30 / 90 characters', () => {
    const s = search();
    s.groups[0]!.headlines = ['A'.repeat(30), 'B'.repeat(30), 'C'];
    s.groups[0]!.descriptions = ['D'.repeat(90), 'E'];
    expect(validateStructure(s)).toEqual([]);
  });

  it('rejects "!" in headlines, duplicates, a missing UTM and a bad budget', () => {
    const s = search();
    s.groups[0]!.headlines = ['Hello!', 'Same', 'same'];
    s.groups[0]!.finalUrl = 'https://zellia.ro/ro';
    s.dailyBudgetBani = 100;
    expect(validateStructure(s).sort()).toEqual(
      [
        'budget_invalid',
        'g1.headlines_exclamation:1',
        'g1.headlines_duplicate:3',
        'g1.url_missing_utm',
      ].sort(),
    );
    s.dailyBudgetBani = 12.5;
    expect(validateStructure(s)).toContain('budget_invalid');
  });

  it('wants keywords, groups and an invalid keyword is flagged', () => {
    const s = search();
    s.groups[0]!.keywords = [{ text: 'Bad!', match: 'phrase', source: 'gsc' }];
    expect(validateStructure(s)).toContain('g1.keyword_invalid');
    s.groups[0]!.keywords = [];
    expect(validateStructure(s)).toContain('g1.keywords_none');
    s.groups = [];
    expect(validateStructure(s)).toContain('groups_none');
  });

  it('checks Performance Max: long headline 90, business name 25, one short description', () => {
    const p = pmax();
    p.longHeadlines = ['L'.repeat(91)];
    p.businessName = 'N'.repeat(26);
    p.descriptions = ['D'.repeat(80), 'E'.repeat(80)];
    expect(validateStructure(p).sort()).toEqual(
      ['business_name_invalid', 'descriptions_short_missing', 'long_headlines_long:1'].sort(),
    );
    p.longHeadlines = [];
    expect(validateStructure(p)).toContain('long_headlines_min:0/1');
  });

  it('checks Meta: primary text 125, headline 40, description 30, audience age', () => {
    const m = meta();
    m.ads[0]!.primaryText = 'P'.repeat(126);
    m.ads[0]!.headline = 'H'.repeat(41);
    m.ads[0]!.description = 'D'.repeat(31);
    m.audience.ageMin = 16;
    expect(validateStructure(m).sort()).toEqual(
      [
        'a1.primary_text_invalid',
        'a1.headline_invalid',
        'a1.description_long',
        'audience_age_invalid',
      ].sort(),
    );
    m.ads[0]!.finalUrl = url('google');
    expect(validateStructure(m)).toContain('a1.url_missing_utm');
    m.ads = [];
    expect(validateStructure(m)).toContain('ads_none');
  });
});

describe('Google Ads Editor export', () => {
  const rows = (csv: string) => {
    const t = parseCsv(csv).rows;
    const head = t[0]!;
    return t.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
  };

  it('writes a BOM, the header and a Paused campaign with a decimal budget', () => {
    const csv = googleAdsEditorCsv(search(), 'ro')!;
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const r = rows(csv);
    expect(r[0]).toMatchObject({
      Campaign: 'Spring – Search',
      'Campaign Type': 'Search',
      Budget: '50.00',
      'Budget type': 'Daily',
      Languages: 'Romanian',
      'Campaign Status': 'Paused',
    });
  });

  it('puts the ad group, keywords, the RSA and the negatives in, all Paused', () => {
    const r = rows(googleAdsEditorCsv(search(), 'ro')!);
    expect(r.find((x) => x['Ad Group'] && !x.Keyword && !x['Ad type'])).toMatchObject({
      'Ad Group': 'Troleri cabină',
      'Ad Group Status': 'Paused',
    });
    const kw = r.filter((x) => x.Keyword && x['Ad Group']);
    expect(kw.map((x) => [x.Keyword, x['Criterion Type'], x.Status])).toEqual([
      ['troler cabină', 'Exact', 'Paused'],
      ['troler cabină ieftin', 'Phrase', 'Paused'],
    ]);
    const ad = r.find((x) => x['Ad type'] === 'Responsive search ad')!;
    expect(ad['Headline 1']).toBe('Titlu 1');
    expect(ad['Headline 5']).toBe('Titlu 5');
    expect(ad['Headline 6']).toBe('');
    expect(ad['Description 2']).toBe('Livrare în toată România.');
    expect(ad['Final URL']).toContain('utm_medium=cpc');
    expect(ad.Status).toBe('Paused');
    const neg = r.filter((x) => x['Criterion Type'] === 'Campaign Negative Phrase');
    expect(neg.map((x) => x.Keyword)).toEqual(['gratis', 'second hand']);
    // nothing in the file is enabled
    expect(r.some((x) => /^(enabled|active)$/i.test(x.Status ?? ''))).toBe(false);
  });

  it('exports Performance Max as a Paused campaign with a Paused asset group', () => {
    const r = rows(googleAdsEditorCsv(pmax(), 'hu')!);
    expect(r[0]).toMatchObject({
      'Campaign Type': 'Performance Max',
      Budget: '80.00',
      Languages: 'Hungarian',
      'Campaign Status': 'Paused',
    });
    expect(r[1]).toMatchObject({
      'Asset Group Status': 'Paused',
      'Long headline 1': 'Trolere și genți de călătorie pentru fiecare drum',
      'Business name': 'Zellia',
    });
  });

  it('keeps a text that starts with a minus or a plus as it is', () => {
    const s = search();
    s.groups[0]!.headlines = ['-20% la troler', '+ spațiu', 'Alt titlu'];
    const ad = rows(googleAdsEditorCsv(s, 'ro')!).find((x) => x['Ad type'])!;
    expect([ad['Headline 1'], ad['Headline 2']]).toEqual(['-20% la troler', '+ spațiu']);
  });

  it('quotes commas, quotes and keeps accents', () => {
    const s = search();
    s.groups[0]!.descriptions = ['Alege, "cel mai bun" model', 'Ținută de oraș'];
    const r = rows(googleAdsEditorCsv(s, 'ro')!);
    const ad = r.find((x) => x['Ad type'])!;
    expect(ad['Description 1']).toBe('Alege, "cel mai bun" model');
    expect(ad['Description 2']).toBe('Ținută de oraș');
  });

  it('has no import file for Meta', () => {
    expect(googleAdsEditorCsv(meta(), 'ro')).toBeNull();
  });
});

describe('copy blocks and texts', () => {
  it('lists keywords as the platform writes them', () => {
    const b = copyBlocks(search());
    expect(b.find((x) => x.key === 'g1.keywords')!.lines).toEqual([
      '[troler cabină]',
      '"troler cabină ieftin"',
    ]);
    expect(b.find((x) => x.key === 'negatives')!.lines).toEqual(['gratis', 'second hand']);
    expect(copyBlocks(meta()).map((x) => x.key)).toEqual([
      'a1.primary',
      'a1.headline',
      'a1.description',
    ]);
    expect(copyBlocks(pmax()).map((x) => x.key)).toContain('search_themes');
  });
  it('lists the texts that people read, with the field to check them by', () => {
    expect(adTexts(search()).filter((t) => t.field === 'rsa_headline')).toHaveLength(5);
    expect(adTexts(meta()).map((t) => t.field)).toEqual(['body', 'body', 'body']);
  });
  it('turns a text area into lines and back', () => {
    expect(fromLines(' a \r\n\r\n b\n')).toEqual(['a', 'b']);
  });
});

describe('money and status', () => {
  it('writes bani as a decimal without floats', () => {
    expect(moneyDecimal(5)).toBe('0.05');
    expect(moneyDecimal(5000)).toBe('50.00');
    expect(moneyDecimal(12345)).toBe('123.45');
  });
  it('lets only a draft change, only a clean draft be approved, only an approved one be exported', () => {
    expect(canEditAd('draft')).toBe(true);
    expect(canEditAd('approved')).toBe(false);
    expect(canApproveAd('draft', [])).toBe(true);
    expect(canApproveAd('draft', ['budget_invalid'])).toBe(false);
    expect(canApproveAd('approved', [])).toBe(false);
    expect(canExportAd('approved')).toBe(true);
    expect(canExportAd('draft')).toBe(false);
  });
});

describe('editing', () => {
  it('parses keyword lines by their quotes and brackets', () => {
    expect(parseKeywordLine('"Troler Cabină"')).toEqual({
      text: 'troler cabină',
      match: 'phrase',
      source: 'catalog',
    });
    expect(parseKeywordLine('[troler]')?.match).toBe('exact');
    expect(parseKeywordLine('troler')?.match).toBe('broad');
    expect(parseKeywordLine('!!')).toBeNull();
  });

  it('edits a search proposal: texts, keywords (source kept), negatives and budget', () => {
    const e = applyEdits(search(), {
      campaignName: ' New name ',
      dailyBudgetBani: 7000,
      negatives: ['Gratis', 'gratis', 'ieftin!'],
      groups: [
        {
          name: 'Cabină',
          keywords: ['[troler cabină]', '"troler nou"', '??'],
          headlines: ['A', 'B', 'C'],
        },
      ],
    });
    if (e.kind !== 'google_search') throw new Error('kind');
    expect(e.campaignName).toBe('New name');
    expect(e.dailyBudgetBani).toBe(7000);
    expect(e.negatives).toEqual(['gratis', 'ieftin']);
    expect(e.groups[0]!.name).toBe('Cabină');
    expect(e.groups[0]!.keywords).toEqual([
      { text: 'troler cabină', match: 'exact', source: 'catalog' },
      { text: 'troler nou', match: 'phrase', source: 'catalog' },
    ]);
    expect(e.groups[0]!.headlines).toEqual(['A', 'B', 'C']);
    expect(e.groups[0]!.descriptions).toHaveLength(2);
    expect(e.groups[0]!.finalUrl).toBe(search().groups[0]!.finalUrl);
    expect(validateStructure(e)).toEqual([]);
  });

  it('edits Performance Max and Meta, leaving the rest', () => {
    const p = applyEdits(pmax(), { businessName: 'Zellia SRL', headlines: ['a', 'b', 'c'] });
    if (p.kind !== 'google_pmax') throw new Error('kind');
    expect(p.businessName).toBe('Zellia SRL');
    expect(p.descriptions).toEqual(pmax().descriptions);
    const m = applyEdits(meta(), {
      ageMin: 30,
      ads: [{ headline: 'Nou', primaryText: undefined }],
    });
    if (m.kind !== 'meta') throw new Error('kind');
    expect(m.audience).toMatchObject({ ageMin: 30, ageMax: 55 });
    expect(m.ads[0]).toMatchObject({ headline: 'Nou', primaryText: meta().ads[0]!.primaryText });
  });
});

describe('parseIssue', () => {
  it('splits scope, code and detail', () => {
    expect(parseIssue('g2.headlines_min:2/3')).toEqual({
      scope: { kind: 'group', n: 2 },
      code: 'headlines_min',
      detail: '2/3',
    });
    expect(parseIssue('a1.url_missing_utm')).toEqual({
      scope: { kind: 'ad', n: 1 },
      code: 'url_missing_utm',
      detail: '',
    });
    expect(parseIssue('text_removed:unverified_price')).toEqual({
      scope: null,
      code: 'text_removed',
      detail: 'unverified_price',
    });
    expect(parseIssue('budget_invalid').scope).toBeNull();
  });
});
