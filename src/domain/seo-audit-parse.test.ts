import { describe, expect, it } from 'vitest';
import { parseAuditHtml } from './seo-audit-parse';

const html = `<!DOCTYPE html><html lang="ro"><head>
<title>Genți de umăr &amp; mai multe | Zelia</title>
<meta name="description" content="Alege o geantă &quot;ușoară&quot;."/>
<meta content="noindex, follow" name="robots"/>
<link rel="canonical" href="https://shop.test/genti"/>
<link rel="alternate" hreflang="ro-RO" href="https://shop.test/genti"/>
<link rel="alternate" hreflang="hu-RO" href="https://shop.test/hu/taskak"/>
<script>self.__next_f.push([1,"<h1>not real</h1>"])</script>
<style>.x::after{content:"<h1>"}</style>
</head><body>
<h1>Genți</h1>
<img src="/a.jpg" alt="Geantă neagră"><img src="/b.jpg"><img src="/c.jpg" alt="">
<a href="/genti/umar">Umăr</a> <a href="/genti/umar#top">Again</a>
<a href="https://shop.test/hu/taskak?x=1">HU</a>
<a href="https://other.test/x">External</a>
<a href="mailto:a@b.c">Mail</a><a href="#main">Skip</a><a href="//cdn.test/x">Proto</a>
<a href="/_next/static/x.js">asset</a><a href="/api/health">api</a>
</body></html>`;

describe('parseAuditHtml', () => {
  const p = parseAuditHtml(html, 'https://shop.test');
  it('reads title and meta with entities decoded and any attribute order', () => {
    expect(p.title).toBe('Genți de umăr & mai multe | Zelia');
    expect(p.description).toBe('Alege o geantă "ușoară".');
    expect(p.robots).toBe('noindex, follow');
    expect(p.lang).toBe('ro');
  });
  it('reads canonical and hreflang links', () => {
    expect(p.canonical).toBe('https://shop.test/genti');
    expect(p.hreflang).toEqual({
      'ro-RO': 'https://shop.test/genti',
      'hu-RO': 'https://shop.test/hu/taskak',
    });
  });
  it('counts H1 elements outside scripts and styles', () => {
    expect(p.h1Count).toBe(1);
  });
  it('counts images without an alt attribute (an empty alt is decorative and fine)', () => {
    expect(p.imagesMissingAlt).toBe(1);
  });
  it('lists unique internal page links as paths, skipping anchors, assets, API and other hosts', () => {
    expect(p.internalLinks).toEqual(['/genti/umar', '/hu/taskak?x=1']);
  });
  it('handles empty and broken input', () => {
    const e = parseAuditHtml('', 'https://shop.test');
    expect(e).toMatchObject({ title: null, description: null, h1Count: 0, internalLinks: [] });
    expect(parseAuditHtml('<title>', 'https://shop.test').title).toBeNull();
  });
});
