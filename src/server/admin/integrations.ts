import {
  validateSupplierConfig,
  type SupplierConfig,
  type SupplierConfigInput,
} from '@/domain/supplier';
import {
  checkFeedUrl,
  validateFeedConfig,
  type FeedConfig,
  type FeedConfigInput,
} from '@/domain/supplier-feed';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { getFeedSetup, getSupplierAdapter, getSupplierConfig } from '@/server/suppliers';
import { allowPrivateFeedHosts, feedHost, sealFeedCredentials } from '@/server/suppliers/feed';
import { latestFeedReport, runFeedSync, type FeedReport } from '@/server/suppliers/feed-sync';
import { countFailedForwards } from '@/server/suppliers/forward';
import { ensureSupplierConnection, recordRun } from '@/server/suppliers/runs';

export type IntegrationsView = {
  supplier: SupplierConfig & {
    lastTestAt: string | null;
    lastTestOk: boolean | null;
  };
  feed: {
    config: FeedConfig;
    /** Host of the stored address (the rest may hold a token and is never shown); null when none is stored. */
    host: string | null;
    hasHeader: boolean;
    report: FeedReport;
  };
  failedForwards: number;
  runs: {
    id: string;
    job: string;
    status: 'RUNNING' | 'SUCCESS' | 'ERROR';
    at: string;
    stats: string;
    error: string | null;
  }[];
};

export async function getIntegrationsView(): Promise<IntegrationsView> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  const config = await getSupplierConfig();
  const feedSetup = await getFeedSetup();
  const runs = row
    ? await prisma.integrationRun.findMany({
        where: { connectionId: row.id },
        orderBy: { startedAt: 'desc' },
        take: 15,
      })
    : [];
  return {
    supplier: {
      ...config,
      lastTestAt: row?.lastTestAt?.toISOString() ?? null,
      lastTestOk: row?.lastTestOk ?? null,
    },
    feed: {
      config: feedSetup.config,
      host: feedSetup.creds ? feedHost(feedSetup.creds.url) : null,
      hasHeader: !!feedSetup.creds?.headerName,
      report: await latestFeedReport(),
    },
    failedForwards: await countFailedForwards(),
    runs: runs.map((r) => ({
      id: r.id,
      job: r.job,
      status: r.status,
      at: r.startedAt.toISOString(),
      stats: Object.entries((r.stats ?? {}) as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · '),
      error: r.error,
    })),
  };
}

export type SupplierSaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** Feed fields of the supplier form; the address and header value are write-only. */
export type FeedFormInput = FeedConfigInput & {
  url: string;
  headerName: string;
  headerValue: string;
  clearHeader: boolean;
};

const feedErrorKey = (k: string) => `feed${k.charAt(0).toUpperCase()}${k.slice(1)}`;

export async function saveSupplierConnection(
  adminId: string,
  input: SupplierConfigInput,
  feedInput?: FeedFormInput,
): Promise<SupplierSaveResult> {
  const v = validateSupplierConfig(input);
  if (!v.ok) return { ok: false, errors: v.errors as Record<string, string> };
  const before = await getSupplierConfig();
  const stored = await getFeedSetup();
  let feedConfig = stored.config;
  let creds = stored.creds;
  if (v.data.adapterId === 'feed' && feedInput) {
    const errors: Record<string, string> = {};
    const fc = validateFeedConfig(feedInput);
    if (!fc.ok) {
      for (const [k, code] of Object.entries(fc.errors)) errors[feedErrorKey(k)] = code;
    } else feedConfig = fc.data;
    const url = feedInput.url.trim();
    const headerName = feedInput.headerName.trim();
    const headerValue = feedInput.headerValue.trim();
    let nextUrl = creds?.url ?? '';
    if (url) {
      const c = checkFeedUrl(url, { allowPrivate: allowPrivateFeedHosts() });
      if (!c.ok) errors.feedUrl = c.code;
      else nextUrl = c.url.toString();
    } else if (!nextUrl) errors.feedUrl = 'required';
    let nextName = creds?.headerName ?? '';
    let nextValue = creds?.headerValue ?? '';
    if (feedInput.clearHeader) {
      nextName = '';
      nextValue = '';
    } else if (headerName || headerValue) {
      if (!headerName) errors.feedHeaderName = 'required';
      else if (!/^[A-Za-z0-9-]{1,40}$/.test(headerName)) errors.feedHeaderName = 'invalid';
      if (!headerValue) errors.feedHeaderValue = 'required';
      else if (headerValue.length > 500 || /[\r\n]/.test(headerValue))
        errors.feedHeaderValue = 'invalid';
      nextName = headerName;
      nextValue = headerValue;
    }
    if (Object.keys(errors).length) return { ok: false, errors };
    creds = { url: nextUrl, headerName: nextName, headerValue: nextValue };
  }
  await ensureSupplierConnection();
  await prisma.integrationConnection.update({
    where: { type: 'SUPPLIER' },
    data: {
      adapterId: v.data.adapterId,
      enabled: true,
      config: { email: v.data.email, autoForward: v.data.autoForward, feed: feedConfig },
      ...(creds ? { encryptedCredentials: sealFeedCredentials(creds) } : {}),
    },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.supplier.save',
    entityType: 'IntegrationConnection',
    before,
    after: {
      ...v.data,
      ...(v.data.adapterId === 'feed'
        ? { feed: feedConfig, feedHost: creds ? feedHost(creds.url) : null }
        : {}),
    },
  });
  return { ok: true };
}

export type FeedSyncActionResult =
  | { ok: true; stats: Record<string, number>; unmatched: number; missing: number }
  | { ok: false; code: string };

/** "Sync now": runs the feed import immediately, whatever the interval says. */
export async function syncFeedNow(adminId: string): Promise<FeedSyncActionResult> {
  const r = await runFeedSync();
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.supplier.feed_sync',
    entityType: 'IntegrationConnection',
    after: r.ok ? { ...r.stats } : { error: r.code },
  });
  if (!r.ok) return { ok: false, code: r.code };
  return {
    ok: true,
    stats: { ...r.stats },
    unmatched: r.unmatched.length,
    missing: r.missing.length,
  };
}

export type TestResult = { ok: boolean; detail: string };

/** "Test connection": asks the active adapter whether it can work and records the outcome. */
export async function testSupplierConnection(adminId: string): Promise<TestResult> {
  const { adapter } = await getSupplierAdapter();
  let result: TestResult;
  try {
    result = await adapter.testConnection();
  } catch (e) {
    result = { ok: false, detail: e instanceof Error ? e.message.slice(0, 200) : 'error' };
  }
  await ensureSupplierConnection();
  await prisma.integrationConnection.update({
    where: { type: 'SUPPLIER' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    job: 'test-connection',
    ok: result.ok,
    stats: { adapter: adapter.id, detail: result.detail },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.supplier.test',
    entityType: 'IntegrationConnection',
    after: { adapter: adapter.id, ok: result.ok },
  });
  return result;
}
