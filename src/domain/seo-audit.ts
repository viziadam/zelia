import type { AppLocale } from '@/i18n/routing';
import type { ParsedPage } from './seo-audit-parse';
import { seoLength } from './seo-templates';

/**
 * SEO audit rules (SPEC-GROWTH S5.6). The crawler hands over what it saw per page; this module turns
 * that into findings with a severity and a score. Pure: no network, no database.
 */

export type Severity = 'error' | 'warning' | 'info';

export const AUDIT_RULES = [
  'status_error',
  'sitemap_redirect',
  'title_missing',
  'title_length',
  'title_duplicate',
  'description_missing',
  'description_length',
  'description_duplicate',
  'h1_missing',
  'h1_multiple',
  'img_alt_missing',
  'canonical_missing',
  'canonical_external',
  'noindex_unexpected',
  'hreflang_no_self',
  'hreflang_not_reciprocal',
  'missing_translation',
  'link_broken',
  'link_redirect',
  'redirect_chain',
] as const;
export type AuditRule = (typeof AUDIT_RULES)[number];

export type Finding = { rule: AuditRule; severity: Severity; detail: string | null };

export const PENALTY: Record<Severity, number> = { error: 25, warning: 10, info: 3 };

export type AuditPage = {
  /** Path of the page (the sitemap URL without its origin). */
  path: string;
  locale: AppLocale;
  /** HTTP status of the page itself; 0 when the request failed. */
  status: number;
  redirectsTo: string | null;
  /** Null unless the page answered 200 with HTML. */
  parsed: ParsedPage | null;
};

/** Result of following an internal link: final status and the number of redirect hops. */
export type LinkStatus = { status: number; hops: number };

export type PageResult = { path: string; locale: AppLocale; score: number; findings: Finding[] };
export type RuleSummary = { rule: AuditRule; severity: Severity; count: number };
export type AuditReport = {
  score: number;
  pages: PageResult[];
  summary: RuleSummary[];
  counts: Record<Severity, number>;
};

export function pageScore(findings: readonly Finding[]): number {
  return Math.max(0, 100 - findings.reduce((sum, f) => sum + PENALTY[f.severity], 0));
}

const pathOf = (url: string): string | null => {
  try {
    const u = new URL(url, 'https://base.invalid');
    return u.pathname.replace(/(.)\/$/, '$1') + u.search;
  } catch {
    return null;
  }
};
const hostOf = (url: string): string | null => {
  try {
    return /^https?:\/\//i.test(url) ? new URL(url).host : null;
  } catch {
    return null;
  }
};
const key = (path: string) => path.replace(/(.)\/$/, '$1');

export function analyzeAudit(
  pages: readonly AuditPage[],
  opts: { siteOrigin: string; links: Readonly<Record<string, LinkStatus>> },
): AuditReport {
  const siteHost = hostOf(opts.siteOrigin);
  const byPath = new Map(pages.map((p) => [key(p.path), p]));

  const dupTitles = new Map<string, number>();
  const dupDescriptions = new Map<string, number>();
  for (const p of pages) {
    if (!p.parsed) continue;
    const t = p.parsed.title?.trim();
    const d = p.parsed.description?.trim();
    if (t) dupTitles.set(`${p.locale}|${t}`, (dupTitles.get(`${p.locale}|${t}`) ?? 0) + 1);
    if (d)
      dupDescriptions.set(`${p.locale}|${d}`, (dupDescriptions.get(`${p.locale}|${d}`) ?? 0) + 1);
  }

  const results: PageResult[] = pages.map((p) => {
    const findings: Finding[] = [];
    const add = (rule: AuditRule, severity: Severity, detail: string | null = null) =>
      findings.push({ rule, severity, detail });

    if (p.status >= 300 && p.status < 400) {
      add('sitemap_redirect', 'warning', p.redirectsTo);
    } else if (p.status !== 200 || !p.parsed) {
      add('status_error', 'error', p.status ? String(p.status) : null);
    } else {
      const d = p.parsed;
      const title = d.title?.trim() ?? '';
      if (!title) add('title_missing', 'error');
      else {
        const len = seoLength('title', title);
        if (len.status === 'short' || len.status === 'long')
          add('title_length', 'warning', String(len.length));
        const n = dupTitles.get(`${p.locale}|${title}`) ?? 0;
        if (n > 1) add('title_duplicate', 'warning', String(n));
      }
      const description = d.description?.trim() ?? '';
      if (!description) add('description_missing', 'warning');
      else {
        const len = seoLength('description', description);
        if (len.status === 'short' || len.status === 'long')
          add('description_length', 'info', String(len.length));
        const n = dupDescriptions.get(`${p.locale}|${description}`) ?? 0;
        if (n > 1) add('description_duplicate', 'warning', String(n));
      }
      if (d.h1Count === 0) add('h1_missing', 'error');
      else if (d.h1Count > 1) add('h1_multiple', 'warning', String(d.h1Count));
      if (d.imagesMissingAlt > 0) add('img_alt_missing', 'warning', String(d.imagesMissingAlt));

      if (!d.canonical) add('canonical_missing', 'warning');
      else {
        const host = hostOf(d.canonical);
        if (host && siteHost && host !== siteHost) add('canonical_external', 'error', host);
      }
      if (d.robots && /noindex/i.test(d.robots)) add('noindex_unexpected', 'error', d.robots);

      const alternates = Object.entries(d.hreflang).flatMap(([lang, url]) => {
        const path = pathOf(url);
        return path ? [[lang, path] as const] : [];
      });
      if (alternates.length) {
        if (!alternates.some(([, path]) => key(path) === key(p.path)))
          add('hreflang_no_self', 'warning');
        for (const [lang, path] of alternates) {
          if (lang === 'x-default' || key(path) === key(p.path)) continue;
          const other = byPath.get(key(path));
          if (!other?.parsed) continue;
          const back = Object.values(other.parsed.hreflang).map((u) => pathOf(u));
          if (!back.some((b) => b !== null && key(b) === key(p.path)))
            add('hreflang_not_reciprocal', 'warning', path);
        }
        // Same title as the Romanian twin on an indexable non-Romanian page: the text was never translated.
        if (p.locale !== 'ro') {
          const selfCanonical = !d.canonical || pathOf(d.canonical) === pathOf(p.path);
          const ro = alternates.find(([lang]) => lang.toLowerCase().startsWith('ro'));
          const roPage = ro ? byPath.get(key(ro[1])) : undefined;
          if (
            selfCanonical &&
            roPage?.parsed?.title &&
            title &&
            roPage.parsed.title.trim() === title
          )
            add('missing_translation', 'warning');
        }
      }

      for (const link of d.internalLinks) {
        const s = opts.links[link] ?? opts.links[key(link)];
        if (!s) continue;
        if (s.status === 0 || s.status >= 400) add('link_broken', 'error', link);
        else if (s.hops > 1) add('redirect_chain', 'warning', link);
        else if (s.hops === 1) add('link_redirect', 'info', link);
      }
    }
    return { path: p.path, locale: p.locale, score: pageScore(findings), findings };
  });

  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  const tally = new Map<string, RuleSummary>();
  for (const r of results)
    for (const f of r.findings) {
      counts[f.severity] += 1;
      const k = `${f.rule}|${f.severity}`;
      const cur = tally.get(k);
      if (cur) cur.count += 1;
      else tally.set(k, { rule: f.rule, severity: f.severity, count: 1 });
    }
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  const summary = [...tally.values()].sort(
    (a, b) => order[a.severity] - order[b.severity] || b.count - a.count,
  );
  const score = results.length
    ? Math.round(results.reduce((s, r) => s + r.score, 0) / results.length)
    : 100;
  return { score, pages: results, summary, counts };
}

/**
 * The pages to check in one run: everything when it fits, else a window of `max` entries that moves
 * on with `seed` (the day number), so a big site is covered over several nights.
 */
export function pickSample<T>(items: readonly T[], max: number, seed: number): T[] {
  if (max <= 0) return [];
  if (items.length <= max) return [...items];
  const start = (Math.abs(Math.trunc(seed)) * max) % items.length;
  return Array.from({ length: max }, (_, i) => items[(start + i) % items.length]!);
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Where the crawler fetches the shop from. An explicit setting wins; otherwise the host the admin is
 * using, but only when it is the shop's own host or a loopback address (the Host header is never
 * trusted to point the crawler at another machine); otherwise the public site URL.
 */
export function resolveAuditBase(input: {
  explicit?: string | null;
  requestHost?: string | null;
  requestProto?: string | null;
  siteUrl: string;
}): string {
  const clean = (u: string) => u.replace(/\/+$/, '');
  if (input.explicit) return clean(input.explicit);
  const host = input.requestHost?.trim().toLowerCase();
  if (host) {
    const hostname = host.replace(/:\d+$/, '');
    let siteHost = '';
    try {
      siteHost = new URL(input.siteUrl).host.toLowerCase();
    } catch {
      siteHost = '';
    }
    if (host === siteHost)
      return clean(`${input.requestProto === 'http' ? 'http' : 'https'}://${host}`);
    if (LOOPBACK.has(hostname)) return `http://${host}`;
  }
  return clean(input.siteUrl);
}

export const AUDIT_MIN_PAGES = 10;
export const AUDIT_MAX_PAGES = 500;

/** Audit switch and page limit from the admin form; the limit must be a whole number in range. */
export function parseAuditSettings(input: {
  enabled: unknown;
  maxPages: unknown;
}):
  | { ok: true; enabled: boolean; maxPages: number }
  | { ok: false; errors: Record<string, 'required' | 'out_of_range'> } {
  const raw = typeof input.maxPages === 'string' ? input.maxPages.trim() : '';
  if (!raw) return { ok: false, errors: { maxPages: 'required' } };
  const n = Number(raw);
  if (!Number.isInteger(n) || n < AUDIT_MIN_PAGES || n > AUDIT_MAX_PAGES)
    return { ok: false, errors: { maxPages: 'out_of_range' } };
  return { ok: true, enabled: input.enabled === true || input.enabled === 'on', maxPages: n };
}
