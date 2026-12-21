import { analyzeAudit, pickSample, type AuditPage, type LinkStatus } from '@/domain/seo-audit';
import { parseAuditHtml } from '@/domain/seo-audit-parse';
import type { AppLocale } from '@/i18n/routing';

/** The crawler's view of a response: no redirects are followed, the body only for 200 HTML. */
export type FetchResult = { status: number; location: string | null; html: string | null };
export type AuditFetcher = { get(path: string): Promise<FetchResult> };

const MAX_BODY_BYTES = 2_000_000;
const MAX_HOPS = 5;

/** Fetches the shop's own pages. Never follows redirects (the audit wants to see them). */
export class HttpAuditFetcher implements AuditFetcher {
  constructor(
    private readonly baseUrl: string,
    private readonly timeoutMs = 10_000,
  ) {}

  async get(path: string): Promise<FetchResult> {
    try {
      const res = await fetch(new URL(path, this.baseUrl), {
        redirect: 'manual',
        headers: { 'user-agent': 'ZeliaSeoAudit/1.0', accept: 'text/html' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      const location = res.headers.get('location');
      const isHtml = (res.headers.get('content-type') ?? '').includes('text/html');
      let html: string | null = null;
      if (res.status === 200 && isHtml) {
        const text = await res.text();
        html = text.length > MAX_BODY_BYTES ? text.slice(0, MAX_BODY_BYTES) : text;
      } else {
        await res.body?.cancel();
      }
      return { status: res.status, location, html };
    } catch {
      return { status: 0, location: null, html: null };
    }
  }
}

/** Test double: serves fixtures by path; unknown paths are 404. Records what was requested. */
export class MockAuditFetcher implements AuditFetcher {
  readonly requested: string[] = [];
  constructor(private readonly pages: Record<string, Partial<FetchResult>>) {}
  async get(path: string): Promise<FetchResult> {
    this.requested.push(path);
    const p = this.pages[path];
    return p
      ? { status: p.status ?? 200, location: p.location ?? null, html: p.html ?? null }
      : { status: 404, location: null, html: null };
  }
}

export type CrawlEntry = { path: string; locale: AppLocale };
export type CrawlOptions = {
  fetcher: AuditFetcher;
  /** Origin the HTML links to (the public site URL); used to recognise internal absolute links. */
  siteOrigin: string;
  entries: readonly CrawlEntry[];
  maxPages: number;
  /** Rotation seed for the sample (the day number). */
  seed: number;
  /** Pause between requests, so the audit never loads the shop. */
  delayMs: number;
  /** Most extra link targets to check besides the sampled pages. */
  linkCheckLimit: number;
  sleep?: (ms: number) => Promise<void>;
};

const pathOnly = (location: string): string => {
  try {
    const u = new URL(location, 'https://base.invalid');
    return u.pathname + u.search;
  } catch {
    return location;
  }
};

export async function crawlSite(
  o: CrawlOptions,
): Promise<{ pages: AuditPage[]; links: Record<string, LinkStatus> }> {
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const pause = () => (o.delayMs > 0 ? sleep(o.delayMs) : Promise.resolve());
  const sample = pickSample(o.entries, o.maxPages, o.seed);

  const pages: AuditPage[] = [];
  for (const e of sample) {
    const r = await o.fetcher.get(e.path);
    pages.push({
      path: e.path,
      locale: e.locale,
      status: r.status,
      redirectsTo: r.location ? pathOnly(r.location) : null,
      parsed: r.status === 200 && r.html ? parseAuditHtml(r.html, o.siteOrigin) : null,
    });
    await pause();
  }

  // Internal link targets: the most linked first, limited; sampled pages already have a status.
  const known = new Map(pages.map((p) => [p.path, p]));
  const uses = new Map<string, number>();
  for (const p of pages)
    for (const l of p.parsed?.internalLinks ?? []) uses.set(l, (uses.get(l) ?? 0) + 1);
  const links: Record<string, LinkStatus> = {};
  const toCheck: string[] = [];
  for (const [l] of [...uses].sort((a, b) => b[1] - a[1])) {
    const seen = known.get(l);
    if (seen) {
      links[l] = { status: seen.status, hops: seen.status >= 300 && seen.status < 400 ? 1 : 0 };
    } else if (toCheck.length < o.linkCheckLimit) toCheck.push(l);
  }
  for (const target of toCheck) {
    let current = target;
    let hops = 0;
    let status = 0;
    for (; hops <= MAX_HOPS;) {
      const r = await o.fetcher.get(current);
      await pause();
      status = r.status;
      if (r.status >= 300 && r.status < 400 && r.location) {
        hops += 1;
        current = pathOnly(r.location);
        continue;
      }
      break;
    }
    links[target] = { status, hops };
  }
  return { pages, links };
}

/** Convenience for tests and the runner: crawl and analyse in one go. */
export async function auditSite(o: CrawlOptions) {
  const { pages, links } = await crawlSite(o);
  return analyzeAudit(pages, { siteOrigin: o.siteOrigin, links });
}
