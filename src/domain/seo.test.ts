import { describe, expect, it } from 'vitest';
import {
  hreflangLanguages,
  isTranslated,
  seoLinks,
  resolveRedirect,
  robotsTxt,
  sitemapIndexXml,
  sitemapUrlsetXml,
  validateRedirect,
  xmlEscape,
} from './seo';

describe('hreflangLanguages', () => {
  it('maps locales to hreflang codes and points x-default to Romanian', () => {
    expect(hreflangLanguages({ ro: '/p/a', hu: '/hu/p/b', en: '/en/p/c' })).toEqual({
      'ro-RO': '/p/a',
      'hu-RO': '/hu/p/b',
      en: '/en/p/c',
      'x-default': '/p/a',
    });
  });
  it('leaves out languages without a translation', () => {
    expect(hreflangLanguages({ ro: '/p/a', en: '/en/p/c' })).toEqual({
      'ro-RO': '/p/a',
      en: '/en/p/c',
      'x-default': '/p/a',
    });
  });
});

describe('isTranslated', () => {
  it('needs a name and a description', () => {
    expect(isTranslated({ name: 'Táska', descriptionShort: 'Rövid', descriptionLong: null })).toBe(
      true,
    );
    expect(
      isTranslated({ name: 'Táska', descriptionShort: null, descriptionLong: '<p>x</p>' }),
    ).toBe(true);
  });
  it('is false when either is blank', () => {
    expect(isTranslated({ name: '  ', descriptionShort: 'x', descriptionLong: 'y' })).toBe(false);
    expect(isTranslated({ name: 'Táska', descriptionShort: ' ', descriptionLong: '' })).toBe(false);
    expect(isTranslated(null)).toBe(false);
  });
});

describe('sitemap xml', () => {
  it('escapes special characters', () => {
    expect(xmlEscape(`a&b<c>"d'`)).toBe('a&amp;b&lt;c&gt;&quot;d&apos;');
  });
  it('writes urls with alternates and lastmod', () => {
    const xml = sitemapUrlsetXml([
      {
        loc: 'https://shop.ro/p/a?x=1&y=2',
        lastmod: new Date('2026-12-01T10:00:00Z'),
        alternates: { 'ro-RO': 'https://shop.ro/p/a', en: 'https://shop.ro/en/p/c' },
      },
    ]);
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
    expect(xml).toContain('<loc>https://shop.ro/p/a?x=1&amp;y=2</loc>');
    expect(xml).toContain('<lastmod>2026-12-01</lastmod>');
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="en" href="https://shop.ro/en/p/c"/>',
    );
  });
  it('writes an empty urlset', () => {
    expect(sitemapUrlsetXml([])).toContain('<urlset');
  });
  it('writes the index', () => {
    const xml = sitemapIndexXml([
      'https://shop.ro/sitemaps/ro.xml',
      'https://shop.ro/sitemaps/hu.xml',
    ]);
    expect(xml).toContain('<sitemapindex');
    expect(xml.match(/<sitemap>/g)).toHaveLength(2);
    expect(xml).toContain('<loc>https://shop.ro/sitemaps/hu.xml</loc>');
  });
});

describe('robotsTxt', () => {
  const txt = robotsTxt('https://shop.ro');
  it('blocks admin, api and the private flows in every language', () => {
    for (const p of [
      '/admin',
      '/api/',
      '/cos',
      '/hu/kosar',
      '/en/cart',
      '/finalizare-comanda',
      '/cont',
    ]) {
      expect(txt).toContain(`Disallow: ${p}`);
    }
  });
  it('lists the sitemap index', () => {
    expect(txt).toContain('Sitemap: https://shop.ro/sitemap.xml');
    expect(txt.startsWith('User-agent: *')).toBe(true);
  });
});

describe('validateRedirect', () => {
  const ok = (v: Parameters<typeof validateRedirect>[0], existing: [string, string][] = []) =>
    validateRedirect(v, new Map(existing));
  it('accepts a path to a path and normalises it', () => {
    expect(ok({ from: 'old/page/', to: '/new', status: 301 })).toEqual({
      ok: true,
      value: { fromPath: '/old/page', toPath: '/new', statusCode: 301 },
    });
  });
  it('accepts an absolute http(s) target', () => {
    const r = ok({ from: '/a', to: 'https://example.com/x', status: 302 });
    expect(r.ok).toBe(true);
  });
  it('rejects bad input', () => {
    const e = (v: Parameters<typeof validateRedirect>[0]) => {
      const r = ok(v);
      return r.ok ? [] : Object.keys(r.errors);
    };
    expect(e({ from: '', to: '/x', status: 301 })).toContain('from');
    expect(e({ from: '/a?x=1', to: '/x', status: 301 })).toContain('from');
    expect(e({ from: '/admin/x', to: '/x', status: 301 })).toContain('from');
    expect(e({ from: '/api/x', to: '/x', status: 301 })).toContain('from');
    expect(e({ from: '/a', to: '', status: 301 })).toContain('to');
    expect(e({ from: '/a', to: 'javascript:alert(1)', status: 301 })).toContain('to');
    expect(e({ from: '/a', to: '//evil.com', status: 301 })).toContain('to');
    expect(e({ from: '/a', to: '/a', status: 301 })).toContain('to');
    expect(e({ from: '/a', to: '/b', status: 200 })).toContain('status');
  });
  it('rejects a duplicate source and a loop', () => {
    expect(ok({ from: '/a', to: '/b', status: 301 }, [['/a', '/c']]).ok).toBe(false);
    const loop = ok({ from: '/b', to: '/a', status: 301 }, [['/a', '/b']]);
    expect(loop.ok).toBe(false);
    if (!loop.ok) expect(loop.errors.to).toBe('loop');
  });
});

describe('resolveRedirect', () => {
  const map = new Map([
    ['/a', { toPath: '/b', statusCode: 301 }],
    ['/b', { toPath: '/c', statusCode: 301 }],
    ['/loop1', { toPath: '/loop2', statusCode: 301 }],
    ['/loop2', { toPath: '/loop1', statusCode: 301 }],
  ]);
  it('follows chains to the final target', () => {
    expect(resolveRedirect(map, '/a')).toEqual({ toPath: '/c', statusCode: 301 });
  });
  it('is null when nothing matches or on a loop', () => {
    expect(resolveRedirect(map, '/zzz')).toBeNull();
    expect(resolveRedirect(map, '/loop1')).toBeNull();
  });
  it('ignores a trailing slash', () => {
    expect(resolveRedirect(map, '/b/')).toEqual({ toPath: '/c', statusCode: 301 });
  });
});

describe('seoLinks', () => {
  const paths = { ro: '/p/a', hu: '/hu/p/b', en: '/en/p/c' };
  it('self-canonical and all translated languages when indexable', () => {
    const r = seoLinks('hu', paths, { ro: true, hu: true, en: false });
    expect(r.canonical).toBe('/hu/p/b');
    expect(r.indexable).toBe(true);
    expect(Object.keys(r.languages).sort()).toEqual(['hu-RO', 'ro-RO', 'x-default']);
  });
  it('points an untranslated language to the Romanian page and keeps it out of the index', () => {
    const r = seoLinks('en', paths, { ro: true, hu: true, en: false });
    expect(r.canonical).toBe('/p/a');
    expect(r.indexable).toBe(false);
    expect(r.languages).not.toHaveProperty('en');
  });
  it('Romanian is always indexable', () => {
    const r = seoLinks('ro', paths, { ro: false, hu: false, en: false });
    expect(r).toEqual({
      canonical: '/p/a',
      indexable: true,
      languages: { 'ro-RO': '/p/a', 'x-default': '/p/a' },
    });
  });
});

describe('sitemapUrlsetXml images', () => {
  it('adds image entries with the image namespace', () => {
    const xml = sitemapUrlsetXml([
      {
        loc: 'https://x.ro/p/a',
        images: [
          { loc: 'https://x.ro/files/a.jpg', title: 'Troler & geantă' },
          { loc: 'https://x.ro/files/b.jpg' },
        ],
      },
      { loc: 'https://x.ro/p/b' },
    ]);
    expect(xml).toContain('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"');
    expect(xml).toContain(
      '<image:image><image:loc>https://x.ro/files/a.jpg</image:loc><image:title>Troler &amp; geantă</image:title></image:image>',
    );
    expect(xml).toContain(
      '<image:image><image:loc>https://x.ro/files/b.jpg</image:loc></image:image>',
    );
    expect(xml.match(/<image:image>/g)).toHaveLength(2);
  });
});
