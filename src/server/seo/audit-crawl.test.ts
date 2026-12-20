import { describe, expect, it } from 'vitest';
import { MockAuditFetcher, auditSite, crawlSite } from './audit-crawl';

const ORIGIN = 'https://shop.test';
const html = (body: string, head = '') =>
  `<html lang="ro"><head><title>Titlu de pagină suficient de lung aici | Zelia</title>
<meta name="description" content="${'Descriere suficient de lungă pentru a fi în intervalul recomandat. '.repeat(2)}">
<link rel="canonical" href="${ORIGIN}/x">${head}</head><body><h1>H</h1>${body}</body></html>`;

const base = {
  siteOrigin: ORIGIN,
  maxPages: 50,
  seed: 0,
  delayMs: 0,
  linkCheckLimit: 10,
  sleep: async () => {},
};

describe('crawlSite', () => {
  it('fetches the sampled pages, then checks linked pages that were not sampled, following redirects', async () => {
    const fetcher = new MockAuditFetcher({
      '/a': { html: html('<a href="/gone">x</a><a href="/old">y</a><a href="/b">z</a>') },
      '/b': { html: html('') },
      '/old': { status: 301, location: `${ORIGIN}/mid` },
      '/mid': { status: 301, location: '/new' },
      '/new': { html: html('') },
    });
    const { pages, links } = await crawlSite({
      ...base,
      fetcher,
      entries: [
        { path: '/a', locale: 'ro' },
        { path: '/b', locale: 'ro' },
      ],
    });
    expect(pages.map((p) => [p.path, p.status])).toEqual([
      ['/a', 200],
      ['/b', 200],
    ]);
    expect(links['/b']).toEqual({ status: 200, hops: 0 }); // sampled: no extra request
    expect(links['/gone']).toEqual({ status: 404, hops: 0 });
    expect(links['/old']).toEqual({ status: 200, hops: 2 });
    expect(fetcher.requested.filter((p) => p === '/b')).toHaveLength(1);
  });
  it('respects the page limit, the link-check limit and records failures', async () => {
    const fetcher = new MockAuditFetcher({
      '/a': { html: html('<a href="/l1">1</a><a href="/l2">2</a><a href="/l3">3</a>') },
      '/b': { html: html('') },
      '/c': { status: 500 },
    });
    const { pages, links } = await crawlSite({
      ...base,
      fetcher,
      maxPages: 3,
      linkCheckLimit: 2,
      entries: ['/a', '/b', '/c', '/d'].map((path) => ({ path, locale: 'ro' as const })),
    });
    expect(pages).toHaveLength(3);
    expect(pages[2]).toMatchObject({ path: '/c', status: 500, parsed: null });
    expect(Object.keys(links)).toHaveLength(2);
  });
});

describe('auditSite', () => {
  it('turns what it saw into findings', async () => {
    const fetcher = new MockAuditFetcher({
      '/a': { html: html('<a href="/gone">x</a><img src="/i.jpg">') },
    });
    const r = await auditSite({ ...base, fetcher, entries: [{ path: '/a', locale: 'ro' }] });
    const rules = r.pages[0]!.findings.map((f) => f.rule);
    expect(rules).toEqual(expect.arrayContaining(['link_broken', 'img_alt_missing']));
    expect(r.counts.error).toBeGreaterThanOrEqual(1);
    expect(r.score).toBeLessThan(100);
  });
});
