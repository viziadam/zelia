// Background worker (S1.15): a small database-backed scheduler. Jobs read their own queue from
// Postgres (e.g. confirmed orders not yet forwarded), claim work with conditional updates and are
// therefore safe to run twice or on two workers at once; there is no separate job broker to run.
import {
  abandonedCartJob,
  backupJob,
  feedSyncJob,
  forwardingJob,
  loyaltyJob,
  ratesJob,
  shoprenterJob,
  reviewRequestJob,
  ga4CollectJob,
  gscCollectJob,
  rumPruneJob,
  speedCollectJob,
  aiJob,
  dailySummaryJob,
  measureJob,
  weeklyReportJob,
  emailSyncJob,
  socialJob,
  strategyJob,
  contentJob,
  adsJob,
  reviewJob,
  seoDailyJob,
  digestJob,
  merchantCollectJob,
  seoAuditJob,
  type JobLog,
} from './jobs';

const log: JobLog = (msg, extra) =>
  console.log(JSON.stringify({ level: 'info', service: 'worker', msg, ...extra }));
const fail = (job: string, e: unknown) =>
  console.error(
    JSON.stringify({
      level: 'error',
      service: 'worker',
      job,
      error: e instanceof Error ? e.message : String(e),
    }),
  );

const TICK_MS = 60_000;
let running = false;

async function tick() {
  if (running) return; // a slow pass never overlaps the next one
  running = true;
  try {
    await forwardingJob(log).catch((e) => fail('forwarding', e));
    await feedSyncJob(log).catch((e) => fail('feed-sync', e));
    await shoprenterJob(log).catch((e) => fail('shoprenter', e));
    await ratesJob(log).catch((e) => fail('rates', e));
    await backupJob(log).catch((e) => fail('backup', e));
    await loyaltyJob(log).catch((e) => fail('loyalty', e));
    await abandonedCartJob(log).catch((e) => fail('abandoned-cart', e));
    await reviewRequestJob(log).catch((e) => fail('review-request', e));
    await seoAuditJob(log).catch((e) => fail('seo-audit', e));
    await gscCollectJob(log).catch((e) => fail('gsc-collect', e));
    await ga4CollectJob(log).catch((e) => fail('ga4-collect', e));
    await speedCollectJob(log).catch((e) => fail('speed-collect', e));
    await merchantCollectJob(log).catch((e) => fail('merchant-collect', e));
    await digestJob(log).catch((e) => fail('digest', e));
    await aiJob(log).catch((e) => fail('ai', e));
    await dailySummaryJob(log).catch((e) => fail('daily-summary', e));
    await seoDailyJob(log).catch((e) => fail('seo-daily', e));
    await measureJob(log).catch((e) => fail('measure', e));
    await weeklyReportJob(log).catch((e) => fail('weekly-report', e));
    await emailSyncJob(log).catch((e) => fail('email-sync', e));
    await socialJob(log).catch((e) => fail('social', e));
    await strategyJob(log).catch((e) => fail('strategy', e));
    await contentJob(log).catch((e) => fail('content', e));
    await adsJob(log).catch((e) => fail('ads', e));
    await reviewJob(log).catch((e) => fail('campaign-review', e));
    await rumPruneJob(log).catch((e) => fail('rum-prune', e));
  } finally {
    running = false;
  }
}

log('worker started');
void tick();
const timer = setInterval(() => void tick(), TICK_MS);

const shutdown = () => {
  log('worker stopping');
  clearInterval(timer);
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
