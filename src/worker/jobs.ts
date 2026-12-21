import { runFeedSyncIfDue } from '@/server/suppliers/feed-sync';
import {
  pollSupplierOrderStatuses,
  runShoprenterSyncIfDue,
} from '@/server/suppliers/shoprenter-sync';
import { isDue } from '@/domain/backup';
import { listBackups, runBackup } from '@/server/backup';
import { latestRates, refreshBnrRates } from '@/server/fx';
import { expireDuePoints, releaseDueEarnings } from '@/server/loyalty';
import { runAbandonedCartPass } from '@/server/newsletter';
import { runReviewRequestPass } from '@/server/reviews';
import { pruneRum } from '@/server/rum';
import { checkBudgetAlert } from '@/server/ai/budget';
import { generateDailySummary, getDailySummary } from '@/server/ai/daily-summary';
import { collectBatches } from '@/server/ai/runner';
import { prisma } from '@/server/db';
import { collectPerformance, enforceCap, liveControlDeps } from '@/server/growth/ads-control';
import { liveContentDeps, prismaContentStore, publishDue } from '@/server/growth/content';
import { liveReviewDeps, reviewMonth } from '@/server/growth/campaign-report';
import { generatePlan, getMonthlyPlan, liveStrategyDeps } from '@/server/growth/strategy';
import { collectSeoSuggestions, runSeoDaily } from '@/server/ai/seo-daily';
import { fillTranslationDrafts } from '@/server/ai/translation-drafts';
import { isDigestDue, sendDigest } from '@/server/growth/digest';
import { isGa4Due, runGa4Collection } from '@/server/growth/ga4-run';
import {
  isCruxDue,
  isPsiDue,
  runCruxCollection,
  runPsiCollection,
} from '@/server/growth/speed-run';
import { bucharestParts, isGscDue, runGscCollection } from '@/server/growth/gsc-run';
import { measureDue } from '@/server/growth/measurement';
import { runWeeklyReportIfDue } from '@/server/growth/weekly-report';
import {
  liveSocialDeps,
  prismaPostStore,
  publishDuePosts,
  refreshPostMetrics,
} from '@/server/growth/social';
import { liveEmailDeps, prismaEmailStore, refreshAllEmails } from '@/server/growth/email-campaign';
import { isMerchantDue, runMerchantCollection } from '@/server/growth/merchant-run';
import { isAuditDue, runAudit } from '@/server/seo/audit-run';
import { getStoreInfo } from '@/server/store-settings';
import { runForwardingPass } from '@/server/suppliers/forward';

export type JobLog = (msg: string, extra?: Record<string, unknown>) => void;

/** Orders confirmed and not yet forwarded go to the supplier (when automatic forwarding is on). */
export async function forwardingJob(log: JobLog, now = new Date()): Promise<void> {
  const r = await runForwardingPass(now);
  if (r.forwarded || r.failed) log('forwarding pass', r);
}

/**
 * Downloads the BNR reference rates once a day. The BNR publishes on working days around 13:00
 * Bucharest time, so from 12:00 UTC a day without a stored rate is retried (at most every 30 minutes).
 */
let lastRatesAttempt = 0;
const RATES_RETRY_MS = 30 * 60_000;

export async function ratesJob(log: JobLog, now = new Date()): Promise<void> {
  const day = now.getUTCDay();
  if (day === 0 || day === 6 || now.getUTCHours() < 12) return;
  const latest = await latestRates('bnr');
  const today = now.toISOString().slice(0, 10);
  if (latest.eurRon?.date.toISOString().slice(0, 10) === today) return;
  if (now.getTime() - lastRatesAttempt < RATES_RETRY_MS) return;
  lastRatesAttempt = now.getTime();
  const r = await refreshBnrRates();
  log(
    r.ok ? 'bnr rates stored' : 'bnr rates unavailable',
    r.ok ? { date: r.rates.date } : { reason: r.reason },
  );
}

/** A database backup once a day (when the newest one is 24 hours old); a failed attempt is retried after 30 minutes. */
let lastBackupAttempt = 0;
const BACKUP_RETRY_MS = 30 * 60_000;

export async function backupJob(log: JobLog, now = new Date()): Promise<void> {
  const [latest] = await listBackups();
  if (!isDue(latest?.at ?? null, now)) return;
  if (now.getTime() - lastBackupAttempt < BACKUP_RETRY_MS) return;
  lastBackupAttempt = now.getTime();
  const r = await runBackup(now);
  log(
    r.ok ? 'backup written' : 'backup failed',
    r.ok ? { file: r.file.name, bytes: r.file.bytes } : { error: r.error },
  );
}

/**
 * Loyalty housekeeping, at most every 30 minutes: pending points whose withdrawal period is over
 * become available, and points past their validity are written off with an EXPIRE entry. Both are
 * idempotent (balances are derived from the ledger either way), so running on two workers is harmless.
 */
let lastLoyaltyRun = 0;
const LOYALTY_EVERY_MS = 30 * 60_000;

export async function loyaltyJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastLoyaltyRun < LOYALTY_EVERY_MS) return;
  lastLoyaltyRun = now.getTime();
  const released = await releaseDueEarnings(now);
  const expired = await expireDuePoints(now);
  if (released || expired.points) log('loyalty pass', { released, ...expired });
}

/** Abandoned-cart reminders, checked every 15 minutes (the delay itself is a setting; see `isAbandonedCartDue`). */
let lastAbandonedRun = 0;
const ABANDONED_EVERY_MS = 15 * 60_000;

export async function abandonedCartJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastAbandonedRun < ABANDONED_EVERY_MS) return;
  lastAbandonedRun = now.getTime();
  const r = await runAbandonedCartPass(now);
  if (r.sent) log('abandoned cart reminders', r);
}

/** Review requests after delivery, checked every 30 minutes (the delay itself is a setting). */
let lastReviewRun = 0;
const REVIEW_EVERY_MS = 30 * 60_000;

export async function reviewRequestJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastReviewRun < REVIEW_EVERY_MS) return;
  lastReviewRun = now.getTime();
  const r = await runReviewRequestPass(now);
  if (r.sent) log('review requests', r);
}

/**
 * Supplier feed import: runs when the feed mode is on and the configured interval has passed since
 * the last run (the run history is the schedule, so a restart does not skip or double a run).
 * A failed run is also a run: the next attempt comes after one interval, never every minute.
 */
export async function feedSyncJob(log: JobLog, now = new Date()): Promise<void> {
  const r = await runFeedSyncIfDue(now);
  if (!r) return;
  log(
    r.ok ? 'supplier feed synced' : 'supplier feed failed',
    r.ok ? { ...r.stats } : { error: r.code },
  );
}

/**
 * Shoprenter mode: stock and prices are polled at the configured interval (the shop has no webhook
 * for products), and forwarded orders are asked about every 10 minutes so a shipment reaches the
 * customer even when a webhook was missed. Both are no-ops in any other mode.
 */
export async function shoprenterJob(log: JobLog, now = new Date()): Promise<void> {
  const sync = await runShoprenterSyncIfDue(now);
  if (sync)
    log(
      sync.ok ? 'shoprenter stock synced' : 'shoprenter sync failed',
      sync.ok ? { ...sync.stats } : { error: sync.code },
    );
  const poll = await pollSupplierOrderStatuses(now);
  if (poll) log('shoprenter order statuses checked', { ...poll });
}

/**
 * Nightly SEO audit of the shop's own pages (S5.6). It crawls only our own site at a gentle pace and
 * needs no key. Without `AUDIT_BASE_URL` it uses the public site URL and stays off for a local one.
 */
let lastAuditAttempt = 0;
const AUDIT_RETRY_MS = 30 * 60_000;

export async function seoAuditJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastAuditAttempt < AUDIT_RETRY_MS) return;
  if (!(await isAuditDue(now))) return;
  lastAuditAttempt = now.getTime();
  const explicit = process.env.AUDIT_BASE_URL?.trim();
  const baseUrl = explicit || (await getStoreInfo()).siteUrl;
  if (!explicit && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(baseUrl)) return;
  const r = await runAudit({ baseUrl, trigger: 'scheduled', now });
  log(r.ok ? 'seo audit done' : 'seo audit not run', r.ok ? { id: r.id } : { code: r.code });
}

let lastRumPrune = '';

/** Keeps the real-user measurement table small: once a day, drop buckets past the retention window. */
export async function rumPruneJob(log: JobLog, now = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  if (lastRumPrune === day) return;
  lastRumPrune = day;
  const removed = await pruneRum(now);
  if (removed > 0) log('rum pruned', { removed });
}

/** Nightly Search Console collection (S6.2); a failed attempt is not repeated before the next day. */
let lastGscAttempt = 0;

export async function gscCollectJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastGscAttempt < 30 * 60_000) return;
  if (!(await isGscDue(now))) return;
  lastGscAttempt = now.getTime();
  const r = await runGscCollection(now);
  log(
    r.ok ? 'gsc collected' : 'gsc not run',
    r.ok ? { days: r.days, rows: r.rows, stopped: r.stopped } : { code: r.code },
  );
}

let lastGa4Attempt = 0;

/** Nightly GA4 collection (S6.3), same retry rule as the Search Console job. */
export async function ga4CollectJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastGa4Attempt < 30 * 60_000) return;
  if (!(await isGa4Due(now))) return;
  lastGa4Attempt = now.getTime();
  const r = await runGa4Collection(now);
  log(
    r.ok ? 'ga4 collected' : 'ga4 not run',
    r.ok ? { rows: r.rows, stopped: r.stopped } : { code: r.code },
  );
}

let lastMerchantAttempt = 0;

/** Daily Merchant Center product statuses (S6.7); one attempt per 30 minutes at most. */
export async function merchantCollectJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastMerchantAttempt < 30 * 60_000) return;
  if (!(await isMerchantDue(now))) return;
  lastMerchantAttempt = now.getTime();
  const r = await runMerchantCollection(now);
  log(
    r.ok ? 'merchant collected' : 'merchant not run',
    r.ok ? { products: r.products, errors: r.errors, stopped: r.stopped } : { code: r.code },
  );
}

let lastSpeedAttempt = 0;

/** Daily Chrome UX Report and weekly PageSpeed Insights collection (S6.4); one attempt per 30 minutes at most. */
export async function speedCollectJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastSpeedAttempt < 30 * 60_000) return;
  const crux = await isCruxDue(now);
  const psi = await isPsiDue(now);
  if (!crux && !psi) return;
  lastSpeedAttempt = now.getTime();
  if (crux) {
    const r = await runCruxCollection(now);
    log(
      r.ok ? 'crux collected' : 'crux not run',
      r.ok ? { rows: r.rows, stopped: r.stopped } : { code: r.code },
    );
  }
  if (psi) {
    const r = await runPsiCollection(now);
    log(
      r.ok ? 'psi collected' : 'psi not run',
      r.ok ? { rows: r.rows, stopped: r.stopped } : { code: r.code },
    );
  }
}

/** The morning summary to the owners: once a day from 07:00 when switched on; a failed attempt is retried after 30 minutes. */
let lastDigestAttempt = 0;
const DIGEST_RETRY_MS = 30 * 60_000;

export async function digestJob(log: JobLog, now = new Date()): Promise<void> {
  if (!(await isDigestDue(now))) return;
  if (now.getTime() - lastDigestAttempt < DIGEST_RETRY_MS) return;
  lastDigestAttempt = now.getTime();
  const r = await sendDigest({ scheduled: true, now });
  log(
    r.ok ? 'morning digest sent' : 'morning digest failed',
    r.ok ? { findings: r.findings } : { reason: r.reason },
  );
}

/** AI layer (S7.1): collects finished batches, expires stuck jobs, warns the owner about the monthly budget. */
export async function aiJob(log: JobLog, now = new Date()): Promise<void> {
  const r = await collectBatches();
  if (r.finished || r.failed || r.expired) log('ai batches collected', r);
  const drafts = await fillTranslationDrafts();
  if (drafts) log('translation drafts filled', { drafts });
  const seo = await collectSeoSuggestions();
  if (seo.ended) log('seo suggestions collected', seo);
  const sent = await checkBudgetAlert(now);
  if (sent) log('ai budget e-mail sent', { level: sent });
}

let lastSummaryAttempt = 0;
const SUMMARY_RETRY_MS = 30 * 60_000;

/**
 * The daily AI summary of the growth overview (S7.4): once a day after 06:00 Bucharest time, in both admin
 * languages. Without an AI connection or budget it does nothing (and costs nothing).
 */
export async function dailySummaryJob(log: JobLog, now = new Date()): Promise<void> {
  const { hour, day } = bucharestParts(now);
  if (hour < 6) return;
  if (now.getTime() - lastSummaryAttempt < SUMMARY_RETRY_MS) return;
  for (const locale of ['hu', 'en'] as const) {
    if ((await getDailySummary(locale))?.day === day) continue;
    lastSummaryAttempt = now.getTime();
    const r = await generateDailySummary(locale, { now });
    if (r === 'not_connected') return;
    log('daily summary', { locale, result: r });
  }
}

const SEO_DAILY_KEY = 'ai.seoDaily.last';
let lastSeoAttempt = 0;

/**
 * The daily SEO suggestion run (S8.2): once a day after 06:00 Bucharest time, once the collectors of the night
 * are done. It sends the day's biggest opportunities to the AI as one batch (half price). Without an AI
 * connection or budget it does nothing and costs nothing; a failed attempt is retried after 30 minutes.
 */
export async function seoDailyJob(log: JobLog, now = new Date()): Promise<void> {
  const { hour, day } = bucharestParts(now);
  if (hour < 6) return;
  if (now.getTime() - lastSeoAttempt < SUMMARY_RETRY_MS) return;
  const last = await prisma.setting.findUnique({ where: { key: SEO_DAILY_KEY } });
  if ((last?.value as { day?: string } | null)?.day === day) return;
  lastSeoAttempt = now.getTime();
  const r = await runSeoDaily({ at: now });
  if (r.stopped === 'not_connected') return;
  log('seo daily', r);
  const value = { day };
  await prisma.setting.upsert({
    where: { key: SEO_DAILY_KEY },
    create: { key: SEO_DAILY_KEY, value },
    update: { value },
  });
}

const MEASURE_KEY = 'growth.measure.last';
let lastMeasureAttempt = 0;

/**
 * Measures the applied changes whose 28 days are over (S8.3): once a day after 07:00 Bucharest time, when the
 * morning's Search Console data is in. A clear result also becomes a lesson for the prompts (Haiku, a fraction of
 * a cent); without an AI connection the measurement is still saved. Nothing due costs one query.
 */
export async function measureJob(log: JobLog, now = new Date()): Promise<void> {
  const { hour, day } = bucharestParts(now);
  if (hour < 7) return;
  if (now.getTime() - lastMeasureAttempt < SUMMARY_RETRY_MS) return;
  const last = await prisma.setting.findUnique({ where: { key: MEASURE_KEY } });
  if ((last?.value as { day?: string } | null)?.day === day) return;
  lastMeasureAttempt = now.getTime();
  const r = await measureDue(now);
  if (r.measured || r.skipped) log('measure', r);
  const value = { day };
  await prisma.setting.upsert({
    where: { key: MEASURE_KEY },
    create: { key: MEASURE_KEY, value },
    update: { value },
  });
}

let lastWeeklyAttempt = 0;

/** The weekly SEO report (S8.4): once a week from Monday 08:00; a failed attempt is retried after 30 minutes. */
export async function weeklyReportJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastWeeklyAttempt < SUMMARY_RETRY_MS) return;
  lastWeeklyAttempt = now.getTime();
  const out = await runWeeklyReportIfDue(now);
  if (out) log('weekly report', { week: out.report.week, narrative: out.narrative });
}

let lastEmailSync = 0;
const EMAIL_SYNC_MS = 60 * 60_000;

/**
 * Reads back what Brevo did with the scheduled and recently sent e-mail campaigns (S9.3): statistics, and the
 * people who unsubscribed there (they are unsubscribed in the shop too). Hourly; nothing watched costs one query.
 */
export async function emailSyncJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastEmailSync < EMAIL_SYNC_MS) return;
  lastEmailSync = now.getTime();
  if (!(await prismaEmailStore.watching(now)).length) return;
  const r = await refreshAllEmails(await liveEmailDeps());
  if (r.checked) log('email sync', r);
}

let lastSocialMetrics = 0;
const SOCIAL_METRICS_MS = 60 * 60_000;

/**
 * Publishes the approved Facebook and Instagram posts whose time has come (S9.4) and, hourly, reads their results
 * back. Every tick costs one query when nothing is due.
 */
export async function socialJob(log: JobLog, now = new Date()): Promise<void> {
  if ((await prismaPostStore.due(now)).length) {
    const r = await publishDuePosts(await liveSocialDeps());
    if (r.published || r.waiting || r.retried || r.failed) log('social publish', r);
  }
  if (now.getTime() - lastSocialMetrics < SOCIAL_METRICS_MS) return;
  lastSocialMetrics = now.getTime();
  if (!(await prismaPostStore.recentlyPublished(now)).length) return;
  const n = await refreshPostMetrics(await liveSocialDeps());
  if (n) log('social metrics', { posts: n });
}

let lastStrategyCheck = 0;
const STRATEGY_CHECK_MS = 6 * 60 * 60_000;

/**
 * The monthly strategy proposal (S9.5), on the first days of the month and only when the owner switched it on:
 * one draft plan for the current month if none exists yet. The plan is a draft; nothing is created until approval.
 */
export async function strategyJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastStrategyCheck < STRATEGY_CHECK_MS) return;
  lastStrategyCheck = now.getTime();
  if (now.getUTCDate() > 3 || !(await getMonthlyPlan())) return;
  const month = now.toISOString().slice(0, 7);
  if (await prisma.marketingPlan.count({ where: { month, status: { not: 'rejected' } } })) return;
  const r = await generatePlan({ month, offer: '', budgetHintRon: 0 }, await liveStrategyDeps());
  log('strategy plan', { month, status: r.status });
}

/** Guides the owner scheduled go live on their day (S9.6); a tick with nothing due costs one query. */
export async function contentJob(log: JobLog, now = new Date()): Promise<void> {
  if (!(await prismaContentStore.due(now.toISOString().slice(0, 10))).length) return;
  const r = await publishDue(await liveContentDeps());
  if (r.published) log('content published', r);
}

let lastAdsCollect = 0;
const ADS_COLLECT_MS = 30 * 60_000;

/**
 * Ads (S9.8): reads the platforms' numbers every half hour and, when the owner set a monthly cap, stops all
 * campaigns once the month's spend reaches it. Without a connected account this costs one query and does nothing.
 */
export async function adsJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastAdsCollect < ADS_COLLECT_MS) return;
  lastAdsCollect = now.getTime();
  const deps = liveControlDeps();
  if (!Object.keys(await deps.clients()).length) return;
  const r = await collectPerformance(deps);
  if (r.failed.length) log('ads collect failed', { platforms: r.failed });
  const cap = await enforceCap(deps);
  if (cap === 'stopped') log('ads cap reached: all campaigns paused');
}

let lastReviewCheck = 0;

/**
 * The monthly campaign review (S9.9): in the first days of a month, the month before gets its lesson for the
 * next strategy; only when the owner switched the monthly automation on, and once per month.
 */
export async function reviewJob(log: JobLog, now = new Date()): Promise<void> {
  if (now.getTime() - lastReviewCheck < STRATEGY_CHECK_MS) return;
  lastReviewCheck = now.getTime();
  if (now.getUTCDate() > 5 || !(await getMonthlyPlan())) return;
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7);
  const r = await reviewMonth(prev, await liveReviewDeps());
  if (r.status === 'done') log('campaign review', { month: prev });
}
