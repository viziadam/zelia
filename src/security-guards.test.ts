import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Static guards for the OWASP review (docs/security-review.md): the cheapest way to keep a forgotten
 * authorisation check or an unsafe sink from slipping into a later slice.
 */
const ROOT = join(__dirname, '..');

function walk(dir: string, match: (path: string) => boolean): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === 'generated' ? [] : walk(full, match);
    return match(full) ? [full] : [];
  });
}

const rel = (p: string) => relative(ROOT, p);
const read = (p: string) => readFileSync(p, 'utf8');
const ADMIN_GUARD = /\b(requireAdmin|getAdminOrNull)\(/;

describe('admin authorisation', () => {
  it('every admin API route checks the admin session (the Auth.js handler excepted)', () => {
    const routes = walk(join(ROOT, 'app/api/admin'), (p) => p.endsWith('route.ts')).filter(
      (p) => !p.includes('[...nextauth]'),
    );
    expect(routes.length).toBeGreaterThan(5);
    expect(routes.filter((p) => !ADMIN_GUARD.test(read(p))).map(rel)).toEqual([]);
  });

  it('every admin page and its server actions check the session', () => {
    const pages = walk(join(ROOT, 'app/admin/(panel)'), (p) => /\/page\.tsx$/.test(p));
    expect(pages.length).toBeGreaterThan(20);
    expect(pages.filter((p) => !ADMIN_GUARD.test(read(p))).map(rel)).toEqual([]);
  });

  it('every exported admin server action calls the guard before doing anything', () => {
    const files = walk(join(ROOT, 'src/server/admin'), (p) => /-actions\.ts$/.test(p));
    expect(files.length).toBeGreaterThan(15);
    const unguarded: string[] = [];
    for (const file of files) {
      const src = read(file);
      const parts = src.split(/^export async function /m).slice(1);
      for (const part of parts) {
        const name = part.slice(0, part.indexOf('('));
        // body up to the next top-level declaration
        const body = part.split(/^(?:export |async function |function |const |type )/m)[0]!;
        if (!ADMIN_GUARD.test(body)) unguarded.push(`${rel(file)}: ${name}`);
      }
    }
    expect(unguarded).toEqual([]);
  });
});

describe('injection sinks', () => {
  const sources = walk(
    ROOT,
    (p) =>
      /\.(ts|tsx)$/.test(p) &&
      !/(\.test\.|\.d\.ts$)/.test(p) &&
      !/\/(node_modules|\.next|e2e|tests|scripts|docs|prisma)\//.test(p),
  );

  it('uses no unsafe raw SQL in application code', () => {
    const offenders = sources.filter((p) => /\$(query|execute)RawUnsafe\(/.test(read(p)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it('renders raw HTML only for sanitised page bodies and escaped JSON-LD', () => {
    const offenders = sources
      .filter((p) => read(p).includes('dangerouslySetInnerHTML'))
      .map(rel)
      .sort();
    expect(offenders).toEqual([
      // guide bodies: `getGuide` sanitises them with sanitizePageHtml before they reach the page
      'app/[locale]/(shop)/guides/[slug]/page.tsx',
      'app/[locale]/(shop)/pages/[slug]/page.tsx',
      // the admin's live preview of a page body: sanitised with the same function as the shop page
      'src/components/admin/content/page-editor.tsx',
      'src/components/seo/json-ld.tsx',
    ]);
    expect(read(join(ROOT, 'src/components/admin/content/page-editor.tsx'))).toMatch(
      /__html: sanitizePageHtml\(/,
    );
    expect(read(join(ROOT, 'src/components/seo/json-ld.tsx'))).toContain(
      "replace(/</g, '\\\\u003c')",
    );
    expect(read(join(ROOT, 'app/[locale]/(shop)/pages/[slug]/page.tsx'))).toMatch(/bodyHtml/);
    expect(read(join(ROOT, 'app/[locale]/(shop)/guides/[slug]/page.tsx'))).toMatch(
      /__html: guide\.bodyHtml/,
    );
    expect(read(join(ROOT, 'src/server/guides.ts'))).toMatch(/bodyHtml: sanitizePageHtml\(/);
  });

  it('does not run eval or the Function constructor', () => {
    const offenders = sources.filter((p) => /\beval\(|new Function\(/.test(read(p)));
    expect(offenders.map(rel)).toEqual([]);
  });
});

describe('webhooks', () => {
  it('Stripe events are verified with the signature before they are handled', () => {
    expect(read(join(ROOT, 'app/api/webhooks/stripe/route.ts'))).toMatch(
      /constructEvent|verify|signature/i,
    );
  });

  it('the supplier webhook compares its secret in constant time and answers 401 otherwise', () => {
    expect(read(join(ROOT, 'src/server/suppliers/shoprenter.ts'))).toMatch(/timingSafeEqual/);
    expect(read(join(ROOT, 'app/api/webhooks/shoprenter/route.ts'))).toMatch(/401/);
  });
});
