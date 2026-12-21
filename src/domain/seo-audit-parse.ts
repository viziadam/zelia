/** Reads the SEO-relevant parts of a rendered page for the audit (SPEC-GROWTH S5.6). Pure, no DOM needed. */

export type ParsedPage = {
  title: string | null;
  description: string | null;
  robots: string | null;
  canonical: string | null;
  lang: string | null;
  /** hreflang code → absolute or relative URL. */
  hreflang: Record<string, string>;
  h1Count: number;
  /** `<img>` elements without any alt attribute (an empty alt marks a decorative image and is fine). */
  imagesMissingAlt: number;
  /** Unique internal page links as path + query (no fragment). */
  internalLinks: string[];
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code =
        e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const stripBlocks = (html: string) =>
  html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '');

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const inner = tag.replace(/^<\s*[a-zA-Z0-9]+/, '').replace(/\/?>$/, '');
  for (let m = re.exec(inner); m; m = re.exec(inner)) {
    out[m[1]!.toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return out;
}

const tagsOf = (html: string, name: string): Record<string, string>[] =>
  [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'gi'))].map((m) => attributes(m[0]));

const SKIP_LINK = /^(#|mailto:|tel:|javascript:|\/\/|\/_next\/|\/api\/|\/uploads\/|\/sitemaps\/)/i;

export function parseAuditHtml(html: string, origin: string): ParsedPage {
  const body = stripBlocks(html);
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html);
  const title = titleMatch ? decode(titleMatch[1]!.trim()) : null;

  let description: string | null = null;
  let robots: string | null = null;
  for (const m of tagsOf(html, 'meta')) {
    const name = m.name?.toLowerCase();
    if (name === 'description' && description === null) description = m.content ?? '';
    if (name === 'robots' && robots === null) robots = m.content ?? '';
  }
  let canonical: string | null = null;
  const hreflang: Record<string, string> = {};
  for (const l of tagsOf(html, 'link')) {
    const rel = (l.rel ?? '').toLowerCase();
    if (rel === 'canonical' && canonical === null && l.href) canonical = l.href;
    if (rel === 'alternate' && l.hreflang && l.href) hreflang[l.hreflang] = l.href;
  }
  const lang = /<html\b[^>]*\blang\s*=\s*["']?([A-Za-z-]+)/i.exec(html)?.[1] ?? null;

  const h1Count = (body.match(/<h1\b/gi) ?? []).length;
  const imagesMissingAlt = tagsOf(body, 'img').filter((i) => !('alt' in i)).length;

  const links = new Set<string>();
  for (const a of tagsOf(body, 'a')) {
    const href = (a.href ?? '').trim();
    if (!href || SKIP_LINK.test(href)) continue;
    let path: string | null = null;
    if (href.startsWith('/')) path = href;
    else {
      try {
        const u = new URL(href);
        if (u.origin === origin) path = u.pathname + u.search;
      } catch {
        path = null;
      }
    }
    if (!path || SKIP_LINK.test(path)) continue;
    links.add(path.split('#')[0]!);
  }
  return {
    title: title || null,
    description: description === null ? null : description.trim() || null,
    robots: robots === null ? null : robots.trim(),
    canonical,
    lang,
    hreflang,
    h1Count,
    imagesMissingAlt,
    internalLinks: [...links],
  };
}
