import {
  ANOMALY_DEFAULTS,
  evaluateAnomalies,
  type Anomaly,
  type AnomalyInput,
} from '@/domain/growth/anomalies';
import { renderDigest, type DigestMail } from '@/domain/growth/digest-email';
import { buildOverview, sumSearch, periods } from '@/domain/growth/overview';
import { RUM_METRICS, type RumMetric } from '@/domain/rum';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { prisma } from '@/server/db';
import { absoluteUrl } from '@/server/email/send-account-email';
import { emailColors } from '@/server/email/shared';
import { resolveMail } from '@/server/email/transport';
import { loadFeedOverview } from '@/server/feeds';
import { getRumSummary } from '@/server/rum';
import { getStoreInfo } from '@/server/store-settings';
import { bucharestDay, bucharestParts } from './gsc-run';
import { loadOverviewInput, loadTodos } from './overview';

const SETTINGS_KEY = 'growth.digest';
const LAST_KEY = 'growth.digest.last';
const SEND_HOUR = 7;
const DAY = 86_400_000;

export type DigestSettings = { enabled: boolean };
export type DigestLast = { day: string; ok: boolean; findings: number; error?: string };

export async function getDigestSettings(): Promise<DigestSettings> {
  const row = await prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
  const v = row?.value as { enabled?: unknown } | null;
  return { enabled: v?.enabled === true };
}

export async function saveDigestSettings(s: DigestSettings): Promise<void> {
  await prisma.setting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value: { enabled: s.enabled } },
    update: { value: { enabled: s.enabled } },
  });
}

export async function getDigestLast(): Promise<DigestLast | null> {
  const row = await prisma.setting.findUnique({ where: { key: LAST_KEY } });
  const v = row?.value as Partial<DigestLast> | null;
  return v && typeof v.day === 'string'
    ? { day: v.day, ok: v.ok === true, findings: Number(v.findings ?? 0), error: v.error }
    : null;
}

async function latestMetric(source: string, metric: string, before?: Date): Promise<number | null> {
  const row = await prisma.metricDaily.findFirst({
    where: { source, metric, ...(before ? { date: { lte: before } } : {}) },
    orderBy: { date: 'desc' },
  });
  return row ? Number(row.value) : null;
}

/** What the rules look at. A source that is not set up gives null, so its rule stays silent. */
export async function loadAnomalyInput(now = new Date()): Promise<AnomalyInput> {
  const input = await loadOverviewInput(7, 'all', now);
  const { current, previous } = periods(7, input.today);
  const clicks = {
    current: sumSearch(input.search, current, 'all').clicks,
    previous: sumSearch(input.search, previous, 'all').clicks,
  };

  const cur = await getRumSummary(7, now);
  const prev = await getRumSummary(7, new Date(now.getTime() - 7 * DAY));
  const pick = (s: Awaited<ReturnType<typeof getRumSummary>>) => {
    const out: Partial<Record<RumMetric, number>> = {};
    let samples = Infinity;
    for (const m of RUM_METRICS) {
      const cell = s.overall.mobile[m];
      if (cell.p75 !== null) {
        out[m] = cell.p75;
        samples = Math.min(samples, cell.samples);
      }
    }
    return { values: out, samples: Number.isFinite(samples) ? samples : 0 };
  };
  const c = pick(cur);
  const p = pick(prev);

  const weekAgo = new Date(`${bucharestDay(new Date(now.getTime() - 7 * DAY))}T00:00:00Z`);
  const feeds = await loadFeedOverview(now);
  const anyFeed = Object.values(feeds.switches).some(Boolean);

  return {
    clicks,
    cwv: { current: c.values, previous: p.values, samples: Math.min(c.samples, p.samples) },
    indexedPages: {
      current: await latestMetric('gsc', 'indexedPages'),
      previous: await latestMetric('gsc', 'indexedPages', weekAgo),
    },
    merchantErrors: await latestMetric('merchant', 'productErrors'),
    feedProblems: anyFeed ? feeds.languages.ro.total - feeds.languages.ro.published : null,
    campaigns: [],
  };
}

export async function buildDigest(
  now = new Date(),
): Promise<{ mail: DigestMail; anomalies: Anomaly[] }> {
  const anomalies = evaluateAnomalies(await loadAnomalyInput(now), ANOMALY_DEFAULTS);
  const overview = buildOverview(await loadOverviewInput(7, 'all', now));
  const t = createTranslator('hu', await loadAdminMessages('hu'));
  const mail = renderDigest({
    brand: (await getStoreInfo()).brandName,
    day: bucharestDay(now),
    adminUrl: await absoluteUrl('/admin/growth'),
    settingsUrl: await absoluteUrl('/admin/growth/digest'),
    overview,
    anomalies,
    newOrders: (await loadTodos()).newOrders,
    t,
    colors: emailColors,
  });
  return { mail, anomalies };
}

export async function ownerEmails(): Promise<string[]> {
  const owners = await prisma.adminUser.findMany({
    where: { role: 'OWNER', active: true },
    select: { email: true },
  });
  return owners.map((o) => o.email);
}

export type SendResult = { ok: true; findings: number } | { ok: false; reason: string };

/** Sends the summary to `to` (default: every active owner). The result of a scheduled send is kept for the admin page. */
export async function sendDigest(
  opts: { to?: string[]; scheduled?: boolean; now?: Date } = {},
): Promise<SendResult> {
  const now = opts.now ?? new Date();
  const recipients = opts.to ?? (await ownerEmails());
  let result: SendResult;
  let findings = 0;
  try {
    const { mail, anomalies } = await buildDigest(now);
    findings = anomalies.length;
    const brand = (await getStoreInfo()).brandName;
    const { transport, from } = await resolveMail(brand);
    if (!transport) result = { ok: false, reason: 'no_transport' };
    else if (!recipients.length) result = { ok: false, reason: 'no_recipient' };
    else {
      for (const to of recipients)
        await transport.send({ to, from, subject: mail.subject, html: mail.html, text: mail.text });
      result = { ok: true, findings };
    }
  } catch {
    result = { ok: false, reason: 'error' };
  }
  if (opts.scheduled || !opts.to) {
    const value: DigestLast = {
      day: bucharestDay(now),
      ok: result.ok,
      findings,
      ...(result.ok ? {} : { error: result.reason }),
    };
    await prisma.setting.upsert({
      where: { key: LAST_KEY },
      create: { key: LAST_KEY, value },
      update: { value },
    });
  }
  return result;
}

/** Once a Bucharest day, from 07:00, when the owner has switched the summary on. */
export async function isDigestDue(now = new Date()): Promise<boolean> {
  const { day, hour } = bucharestParts(now);
  if (hour < SEND_HOUR) return false;
  if (!(await getDigestSettings()).enabled) return false;
  return (await getDigestLast())?.day !== day;
}
