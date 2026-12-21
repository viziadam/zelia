import type { Prisma } from '@/generated/prisma/client';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import type { AuditReport } from '@/domain/seo-audit';
import { prisma } from '@/server/db';
import { sitemapEntries } from '@/server/seo/sitemap';
import { getStoreInfo } from '@/server/store-settings';
import {
  HttpAuditFetcher,
  auditSite,
  type AuditFetcher,
  type CrawlEntry,
} from '@/server/seo/audit-crawl';

export const AUDIT_ENABLED_KEY = 'seo.audit.enabled';
export const AUDIT_MAX_PAGES_KEY = 'seo.audit.maxPages';
export const DEFAULT_MAX_PAGES = 60;
export const MIN_MAX_PAGES = 10;
export const MAX_MAX_PAGES = 500;

const KEEP_RUNS = 30;
const STALE_MS = 30 * 60_000;
const DELAY_MS = 150;
const LINK_CHECK_LIMIT = 60;

export async function getAuditSettings(): Promise<{ enabled: boolean; maxPages: number }> {
  const rows = await prisma.setting.findMany({
    where: { key: { in: [AUDIT_ENABLED_KEY, AUDIT_MAX_PAGES_KEY] } },
  });
  const v = (k: string) => rows.find((r) => r.key === k)?.value;
  const n = Number(v(AUDIT_MAX_PAGES_KEY));
  return {
    enabled: v(AUDIT_ENABLED_KEY) !== false,
    maxPages:
      Number.isInteger(n) && n >= MIN_MAX_PAGES && n <= MAX_MAX_PAGES ? n : DEFAULT_MAX_PAGES,
  };
}

async function loadEntries(): Promise<CrawlEntry[]> {
  const out: CrawlEntry[] = [];
  for (const locale of LOCALES) {
    for (const e of await sitemapEntries(locale as AppLocale)) {
      try {
        const u = new URL(e.loc);
        out.push({ path: u.pathname + u.search, locale });
      } catch {
        // a malformed sitemap URL is skipped; the sitemap tests cover its shape
      }
    }
  }
  return out;
}

export type RunResult =
  { ok: true; id: string } | { ok: false; code: 'already_running' | 'failed' };

/** Crawls the shop's own sitemap URLs (a rotating sample), stores the report and prunes old runs. */
export async function runAudit(o: {
  baseUrl: string;
  trigger: 'manual' | 'scheduled';
  now?: Date;
  fetcher?: AuditFetcher;
  delayMs?: number;
}): Promise<RunResult> {
  const now = o.now ?? new Date();
  await prisma.seoAuditRun.updateMany({
    where: { status: 'RUNNING', startedAt: { lt: new Date(now.getTime() - STALE_MS) } },
    data: { status: 'FAILED', error: 'timeout', finishedAt: now },
  });
  if ((await prisma.seoAuditRun.count({ where: { status: 'RUNNING' } })) > 0)
    return { ok: false, code: 'already_running' };

  const run = await prisma.seoAuditRun.create({
    data: { trigger: o.trigger, startedAt: now },
  });
  try {
    const [{ siteUrl }, { maxPages }, entries] = await Promise.all([
      getStoreInfo(),
      getAuditSettings(),
      loadEntries(),
    ]);
    const report = await auditSite({
      fetcher: o.fetcher ?? new HttpAuditFetcher(o.baseUrl),
      siteOrigin: siteUrl,
      entries,
      maxPages,
      seed: Math.floor(now.getTime() / 86_400_000),
      delayMs: o.delayMs ?? DELAY_MS,
      linkCheckLimit: LINK_CHECK_LIMIT,
    });
    await prisma.seoAuditRun.update({
      where: { id: run.id },
      data: {
        status: 'DONE',
        finishedAt: new Date(),
        pagesChecked: report.pages.length,
        score: report.score,
        report: report as unknown as Prisma.InputJsonValue,
      },
    });
    const old = await prisma.seoAuditRun.findMany({
      orderBy: { startedAt: 'desc' },
      skip: KEEP_RUNS,
      select: { id: true },
    });
    if (old.length)
      await prisma.seoAuditRun.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
    return { ok: true, id: run.id };
  } catch (e) {
    await prisma.seoAuditRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        finishedAt: new Date(),
        error: (e instanceof Error ? e.message : String(e)).slice(0, 300),
      },
    });
    return { ok: false, code: 'failed' };
  }
}

export type AuditView = {
  run: {
    id: string;
    startedAt: Date;
    finishedAt: Date | null;
    status: string;
    trigger: string;
    pagesChecked: number;
    score: number | null;
    error: string | null;
  };
  report: AuditReport | null;
};

export async function getLatestAudit(): Promise<AuditView | null> {
  const run = await prisma.seoAuditRun.findFirst({ orderBy: { startedAt: 'desc' } });
  if (!run) return null;
  return {
    run: {
      id: run.id,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      status: run.status,
      trigger: run.trigger,
      pagesChecked: run.pagesChecked,
      score: run.score,
      error: run.error,
    },
    report: (run.report as unknown as AuditReport | null) ?? null,
  };
}

export async function getAuditHistory(limit = 10) {
  return prisma.seoAuditRun.findMany({
    where: { status: 'DONE' },
    orderBy: { startedAt: 'desc' },
    take: limit,
    select: { id: true, startedAt: true, score: true, pagesChecked: true },
  });
}

/** The nightly run: enabled, between 01:00 and 04:59 UTC, and no run started in the last 20 hours. */
export async function isAuditDue(now: Date): Promise<boolean> {
  const hour = now.getUTCHours();
  if (hour < 1 || hour > 4) return false;
  if (!(await getAuditSettings()).enabled) return false;
  const last = await prisma.seoAuditRun.findFirst({
    where: { startedAt: { gt: new Date(now.getTime() - 20 * 3_600_000) } },
    select: { id: true },
  });
  return !last;
}
