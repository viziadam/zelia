import { describe, expect, it } from 'vitest';
import {
  PENALTY,
  analyzeAudit,
  pageScore,
  pickSample,
  parseAuditSettings,
  resolveAuditBase,
  type AuditPage,
  type AuditRule,
  type Finding,
} from './seo-audit';
import type { ParsedPage } from './seo-audit-parse';

const ORIGIN = 'https://shop.test';
const TITLE = 'Genți de umăr pentru fiecare zi | Zelia'; // 39 chars
const DESC =
  'Alege geanta de umăr potrivită: modele ușoare, încăpătoare și rezistente, livrate în 2–4 zile lucrătoare în toată România.'; // 120+

const parsed = (over: Partial<ParsedPage> = {}): ParsedPage => ({
  title: TITLE,
  description: DESC,
  robots: null,
  canonical: `${ORIGIN}/genti`,
  lang: 'ro',
  hreflang: {},
  h1Count: 1,
  imagesMissingAlt: 0,
  internalLinks: [],
  ...over,
});

const page = (
  path: string,
  over: Partial<AuditPage> = {},
  p: Partial<ParsedPage> = {},
): AuditPage => ({
  path,
  locale: 'ro',
  status: 200,
  redirectsTo: null,
  parsed: parsed({ canonical: `${ORIGIN}${path}`, ...p }),
  ...over,
});

const rules = (
  pages: AuditPage[],
  links: Record<string, { status: number; hops: number }> = {},
) => {
  const r = analyzeAudit(pages, { siteOrigin: ORIGIN, links });
  return Object.fromEntries(r.pages.map((x) => [x.path, x.findings.map((f) => f.rule)])) as Record<
    string,
    AuditRule[]
  >;
};
const one = (p: AuditPage, links = {}) => rules([p], links)[p.path]!;

describe('page rules', () => {
  it('a healthy page has no findings and scores 100', () => {
    const r = analyzeAudit([page('/genti')], { siteOrigin: ORIGIN, links: {} });
    expect(r.pages[0]!.findings).toEqual([]);
    expect(r.pages[0]!.score).toBe(100);
    expect(r.score).toBe(100);
  });
  it('title: missing is an error; short and long are warnings', () => {
    expect(one(page('/a', {}, { title: null }))).toContain('title_missing');
    expect(one(page('/a', {}, { title: 'Short' }))).toContain('title_length');
    expect(one(page('/a', {}, { title: 'x'.repeat(80) }))).toContain('title_length');
    expect(one(page('/a', {}, { title: TITLE }))).not.toContain('title_length');
  });
  it('description: missing and length', () => {
    expect(one(page('/a', {}, { description: null }))).toContain('description_missing');
    expect(one(page('/a', {}, { description: 'Too short.' }))).toContain('description_length');
    expect(one(page('/a', {}, { description: 'x'.repeat(200) }))).toContain('description_length');
  });
  it('h1: exactly one', () => {
    expect(one(page('/a', {}, { h1Count: 0 }))).toContain('h1_missing');
    expect(one(page('/a', {}, { h1Count: 2 }))).toContain('h1_multiple');
  });
  it('images without alt', () => {
    const f = analyzeAudit([page('/a', {}, { imagesMissingAlt: 3 })], {
      siteOrigin: ORIGIN,
      links: {},
    }).pages[0]!.findings.find((x) => x.rule === 'img_alt_missing');
    expect(f).toMatchObject({ severity: 'warning', detail: '3' });
  });
  it('canonical: missing, and pointing to another host', () => {
    expect(one(page('/a', {}, { canonical: null }))).toContain('canonical_missing');
    expect(one(page('/a', {}, { canonical: 'https://evil.test/a' }))).toContain(
      'canonical_external',
    );
    expect(one(page('/a', {}, { canonical: '/a' }))).not.toContain('canonical_external');
  });
  it('an indexing block on a page that is in the sitemap is an error', () => {
    expect(one(page('/a', {}, { robots: 'noindex, follow' }))).toContain('noindex_unexpected');
    expect(one(page('/a', {}, { robots: 'index, follow' }))).not.toContain('noindex_unexpected');
  });
  it('status: errors and redirects in the sitemap, with no further checks on them', () => {
    expect(one(page('/a', { status: 404, parsed: null }))).toEqual(['status_error']);
    expect(one(page('/a', { status: 301, parsed: null, redirectsTo: '/b' }))).toEqual([
      'sitemap_redirect',
    ]);
    expect(one(page('/a', { status: 0, parsed: null }))).toEqual(['status_error']);
  });
  it('hreflang: a page must list itself', () => {
    const p = page('/genti', {}, { hreflang: { 'hu-RO': `${ORIGIN}/hu/taskak` } });
    expect(one(p)).toContain('hreflang_no_self');
    const ok = page('/genti', {}, { hreflang: { 'ro-RO': `${ORIGIN}/genti` } });
    expect(one(ok)).not.toContain('hreflang_no_self');
  });
});

describe('cross-page rules', () => {
  it('duplicate titles and descriptions within a language', () => {
    const r = rules([
      page('/a'),
      page('/b'),
      page(
        '/c',
        {},
        {
          title: 'Different title that is long enough ok',
          description: 'Another description '.repeat(6),
        },
      ),
    ]);
    expect(r['/a']).toEqual(expect.arrayContaining(['title_duplicate', 'description_duplicate']));
    expect(r['/b']).toEqual(expect.arrayContaining(['title_duplicate', 'description_duplicate']));
    expect(r['/c']).not.toContain('title_duplicate');
    // the same title in two languages is not a duplicate (see missing_translation)
    const lang = rules([page('/a'), page('/hu/a', { locale: 'hu' })]);
    expect(lang['/a']).not.toContain('title_duplicate');
  });
  it('hreflang must be reciprocal between crawled pages', () => {
    const a = page(
      '/genti',
      {},
      { hreflang: { 'ro-RO': `${ORIGIN}/genti`, 'hu-RO': `${ORIGIN}/hu/taskak` } },
    );
    const bBroken = page(
      '/hu/taskak',
      { locale: 'hu' },
      {
        title: 'Táskák kategória oldala nálunk | Zelia',
        description: 'Magyar leírás '.repeat(10),
        hreflang: { 'hu-RO': `${ORIGIN}/hu/taskak` },
      },
    );
    expect(rules([a, bBroken])['/genti']).toContain('hreflang_not_reciprocal');
    const bOk = page(
      '/hu/taskak',
      { locale: 'hu' },
      {
        title: 'Táskák kategória oldala nálunk | Zelia',
        description: 'Magyar leírás '.repeat(10),
        hreflang: { 'hu-RO': `${ORIGIN}/hu/taskak`, 'ro-RO': `${ORIGIN}/genti` },
      },
    );
    expect(rules([a, bOk])['/genti']).not.toContain('hreflang_not_reciprocal');
    // a target that was not crawled cannot be judged
    expect(rules([a])['/genti']).not.toContain('hreflang_not_reciprocal');
  });
  it('a translated page that still has the Romanian title is flagged', () => {
    const ro = page(
      '/genti',
      {},
      { hreflang: { 'ro-RO': `${ORIGIN}/genti`, 'hu-RO': `${ORIGIN}/hu/taskak` } },
    );
    const hu = page(
      '/hu/taskak',
      { locale: 'hu' },
      { hreflang: { 'hu-RO': `${ORIGIN}/hu/taskak`, 'ro-RO': `${ORIGIN}/genti` } },
    );
    expect(rules([ro, hu])['/hu/taskak']).toContain('missing_translation');
  });
  it('internal links to broken pages, redirects and chains', () => {
    const p = page('/a', {}, { internalLinks: ['/gone', '/moved', '/chain', '/fine'] });
    const f = analyzeAudit([p], {
      siteOrigin: ORIGIN,
      links: {
        '/gone': { status: 404, hops: 0 },
        '/moved': { status: 200, hops: 1 },
        '/chain': { status: 200, hops: 3 },
        '/fine': { status: 200, hops: 0 },
      },
    }).pages[0]!.findings;
    const by = (rule: AuditRule) => f.find((x) => x.rule === rule);
    expect(by('link_broken')).toMatchObject({ severity: 'error', detail: '/gone' });
    expect(by('link_redirect')).toMatchObject({ severity: 'info', detail: '/moved' });
    expect(by('redirect_chain')).toMatchObject({ severity: 'warning', detail: '/chain' });
  });
});

describe('scores and summary', () => {
  const f = (severity: Finding['severity']): Finding => ({
    rule: 'title_missing',
    severity,
    detail: null,
  });
  it('subtracts a penalty per finding and never goes below zero', () => {
    expect(pageScore([f('error'), f('warning'), f('info')])).toBe(
      100 - PENALTY.error - PENALTY.warning - PENALTY.info,
    );
    expect(pageScore(Array.from({ length: 10 }, () => f('error')))).toBe(0);
  });
  it('averages page scores and counts findings per rule', () => {
    const r = analyzeAudit([page('/a', {}, { title: null }), page('/b')], {
      siteOrigin: ORIGIN,
      links: {},
    });
    expect(r.score).toBe(Math.round((r.pages[0]!.score + r.pages[1]!.score) / 2));
    expect(r.summary.find((s) => s.rule === 'title_missing')).toMatchObject({
      severity: 'error',
      count: 1,
    });
    expect(r.counts).toMatchObject({ error: 1 });
  });
  it('an empty crawl scores 100 and has no findings', () => {
    expect(analyzeAudit([], { siteOrigin: ORIGIN, links: {} })).toMatchObject({
      score: 100,
      pages: [],
      summary: [],
    });
  });
});

describe('pickSample', () => {
  const items = ['a', 'b', 'c', 'd', 'e'];
  it('returns everything when it fits', () => {
    expect(pickSample(items, 5, 3)).toEqual(items);
    expect(pickSample(items, 9, 3)).toEqual(items);
  });
  it('moves a window with the seed and wraps around', () => {
    expect(pickSample(items, 2, 0)).toEqual(['a', 'b']);
    expect(pickSample(items, 2, 1)).toEqual(['c', 'd']);
    expect(pickSample(items, 2, 2)).toEqual(['e', 'a']);
  });
  it('is empty for a zero limit', () => {
    expect(pickSample(items, 0, 1)).toEqual([]);
  });
});

describe('resolveAuditBase', () => {
  const siteUrl = 'https://zellia.ro';
  it('prefers the explicit base, trimmed', () => {
    expect(resolveAuditBase({ explicit: 'http://web:3000/', requestHost: 'x.test', siteUrl })).toBe(
      'http://web:3000',
    );
  });
  it('uses the request host when it is the shop host (with the request protocol) or loopback', () => {
    expect(resolveAuditBase({ requestHost: 'zellia.ro', requestProto: 'https', siteUrl })).toBe(
      'https://zellia.ro',
    );
    expect(resolveAuditBase({ requestHost: 'localhost:3100', requestProto: 'http', siteUrl })).toBe(
      'http://localhost:3100',
    );
    expect(resolveAuditBase({ requestHost: '127.0.0.1:3100', siteUrl })).toBe(
      'http://127.0.0.1:3100',
    );
  });
  it('never follows an arbitrary host header', () => {
    expect(resolveAuditBase({ requestHost: 'evil.test', siteUrl })).toBe('https://zellia.ro');
    expect(resolveAuditBase({ requestHost: '169.254.169.254', siteUrl })).toBe('https://zellia.ro');
    expect(resolveAuditBase({ siteUrl: 'https://zellia.ro/' })).toBe('https://zellia.ro');
  });
});

describe('parseAuditSettings', () => {
  it('accepts a whole number in range and the checkbox value', () => {
    expect(parseAuditSettings({ enabled: 'on', maxPages: ' 80 ' })).toEqual({
      ok: true,
      enabled: true,
      maxPages: 80,
    });
    expect(parseAuditSettings({ enabled: null, maxPages: '10' })).toMatchObject({ enabled: false });
  });
  it('rejects empty, fractional and out-of-range limits', () => {
    expect(parseAuditSettings({ enabled: 'on', maxPages: '' })).toEqual({
      ok: false,
      errors: { maxPages: 'required' },
    });
    for (const v of ['9', '501', '12.5', 'abc'])
      expect(parseAuditSettings({ enabled: 'on', maxPages: v })).toEqual({
        ok: false,
        errors: { maxPages: 'out_of_range' },
      });
  });
});
