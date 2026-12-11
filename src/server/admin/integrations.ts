import {
  validateSupplierConfig,
  type SupplierConfig,
  type SupplierConfigInput,
} from '@/domain/supplier';
import {
  validateShoprenterConfig,
  type ShoprenterConfig,
  type ShoprenterConfigInput,
} from '@/domain/shoprenter';
import {
  checkFeedUrl,
  validateFeedConfig,
  type FeedConfig,
  type FeedConfigInput,
} from '@/domain/supplier-feed';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import {
  getFeedSetup,
  getShoprenterSetup,
  getSupplierAdapter,
  getSupplierConfig,
} from '@/server/suppliers';
import { allowPrivateFeedHosts, feedHost } from '@/server/suppliers/feed';
import { sealSupplierSecrets, type SupplierSecrets } from '@/server/suppliers/secrets';
import {
  runShoprenterSync,
  pollSupplierOrderStatuses,
  SHOPRENTER_SYNC_JOB,
} from '@/server/suppliers/shoprenter-sync';
import { absoluteUrl } from '@/server/email/send-account-email';
import { randomBytes } from 'node:crypto';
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
  shoprenter: {
    config: ShoprenterConfig;
    hasCredentials: boolean;
    /** The full webhook address with the key; the Integrations area is owner-only. */
    webhookUrl: string | null;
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
  const sr = await getShoprenterSetup();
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
    shoprenter: {
      config: sr.config,
      hasCredentials: !!sr.creds,
      webhookUrl: sr.creds?.webhookSecret
        ? await absoluteUrl(`/api/webhooks/shoprenter?key=${sr.creds.webhookSecret}`)
        : null,
      report: await latestFeedReport(SHOPRENTER_SYNC_JOB),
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

/** Shoprenter fields of the supplier form; the client id and secret are write-only. */
export type ShoprenterFormInput = ShoprenterConfigInput & {
  clientId: string;
  clientSecret: string;
  regenerateKey: boolean;
};

const fieldKey = (prefix: string, k: string) =>
  `${prefix}${k.charAt(0).toUpperCase()}${k.slice(1)}`;

type Errors = Record<string, string>;

/** Validates the feed part; returns the settings and secrets to store, or the errors. */
function prepareFeed(
  input: FeedFormInput,
  stored: { config: FeedConfig; creds: SupplierSecrets['feed'] | null },
):
  | { ok: true; config: FeedConfig; creds: NonNullable<SupplierSecrets['feed']> }
  | { ok: false; errors: Errors } {
  const errors: Errors = {};
  let config = stored.config;
  const fc = validateFeedConfig(input);
  if (!fc.ok) {
    for (const [k, code] of Object.entries(fc.errors)) errors[fieldKey('feed', k)] = code;
  } else config = fc.data;
  const url = input.url.trim();
  const headerName = input.headerName.trim();
  const headerValue = input.headerValue.trim();
  let nextUrl = stored.creds?.url ?? '';
  if (url) {
    const c = checkFeedUrl(url, { allowPrivate: allowPrivateFeedHosts() });
    if (!c.ok) errors.feedUrl = c.code;
    else nextUrl = c.url.toString();
  } else if (!nextUrl) errors.feedUrl = 'required';
  let nextName = stored.creds?.headerName ?? '';
  let nextValue = stored.creds?.headerValue ?? '';
  if (input.clearHeader) {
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
  return {
    ok: true,
    config,
    creds: { url: nextUrl, headerName: nextName, headerValue: nextValue },
  };
}

const CLIENT_FIELD = /^[\x21-\x7e]{1,200}$/;

function prepareShoprenter(
  input: ShoprenterFormInput,
  stored: Awaited<ReturnType<typeof getShoprenterSetup>>,
):
  | { ok: true; config: ShoprenterConfig; creds: NonNullable<SupplierSecrets['shoprenter']> }
  | { ok: false; errors: Errors } {
  const errors: Errors = {};
  let config = stored.config;
  const v = validateShoprenterConfig(input, { testBaseUrl: stored.config.testBaseUrl });
  if (!v.ok) {
    for (const [k, code] of Object.entries(v.errors)) errors[fieldKey('shoprenter', k)] = code;
  } else config = v.data;
  const clientId = input.clientId.trim();
  const clientSecret = input.clientSecret.trim();
  let nextId = stored.creds?.clientId ?? '';
  let nextSecret = stored.creds?.clientSecret ?? '';
  if (clientId || clientSecret) {
    if (!clientId) errors.shoprenterClientId = 'required';
    else if (!CLIENT_FIELD.test(clientId)) errors.shoprenterClientId = 'invalid';
    if (!clientSecret) errors.shoprenterClientSecret = 'required';
    else if (!CLIENT_FIELD.test(clientSecret)) errors.shoprenterClientSecret = 'invalid';
    nextId = clientId;
    nextSecret = clientSecret;
  } else if (!stored.creds) {
    errors.shoprenterClientId = 'required';
    errors.shoprenterClientSecret = 'required';
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const webhookSecret =
    input.regenerateKey || !stored.creds?.webhookSecret
      ? randomBytes(24).toString('base64url')
      : stored.creds.webhookSecret;
  return { ok: true, config, creds: { clientId: nextId, clientSecret: nextSecret, webhookSecret } };
}

export async function saveSupplierConnection(
  adminId: string,
  input: SupplierConfigInput,
  extra: { feed?: FeedFormInput; shoprenter?: ShoprenterFormInput } = {},
): Promise<SupplierSaveResult> {
  const v = validateSupplierConfig(input);
  if (!v.ok) return { ok: false, errors: v.errors as Record<string, string> };
  const before = await getSupplierConfig();
  const feedStored = await getFeedSetup();
  const srStored = await getShoprenterSetup();
  const secrets: SupplierSecrets = {};
  if (feedStored.creds) secrets.feed = feedStored.creds;
  if (srStored.creds) secrets.shoprenter = srStored.creds;
  let feedConfig = feedStored.config;
  let srConfig = srStored.config;
  if (v.data.adapterId === 'feed' && extra.feed) {
    const r = prepareFeed(extra.feed, feedStored);
    if (!r.ok) return { ok: false, errors: r.errors };
    feedConfig = r.config;
    secrets.feed = r.creds;
  }
  if (v.data.adapterId === 'shoprenter' && extra.shoprenter) {
    const r = prepareShoprenter(extra.shoprenter, srStored);
    if (!r.ok) return { ok: false, errors: r.errors };
    srConfig = r.config;
    secrets.shoprenter = r.creds;
  }
  await ensureSupplierConnection();
  await prisma.integrationConnection.update({
    where: { type: 'SUPPLIER' },
    data: {
      adapterId: v.data.adapterId,
      enabled: true,
      config: {
        email: v.data.email,
        autoForward: v.data.autoForward,
        feed: feedConfig,
        shoprenter: srConfig,
      },
      encryptedCredentials: Object.keys(secrets).length ? sealSupplierSecrets(secrets) : null,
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
        ? { feed: feedConfig, feedHost: secrets.feed ? feedHost(secrets.feed.url) : null }
        : {}),
      ...(v.data.adapterId === 'shoprenter'
        ? {
            shoprenter: { ...srConfig, testBaseUrl: undefined },
            regeneratedKey: !!extra.shoprenter?.regenerateKey,
          }
        : {}),
    },
  });
  return { ok: true };
}

export type FeedSyncActionResult =
  | { ok: true; stats: Record<string, number>; unmatched: number; missing: number }
  | { ok: false; code: string };

/** "Sync now": runs the import of the active mode immediately, whatever the interval says. */
export async function syncFeedNow(adminId: string): Promise<FeedSyncActionResult> {
  const { config } = await getSupplierAdapter();
  const shoprenter = config.adapterId === 'shoprenter';
  const r = shoprenter ? await runShoprenterSync() : await runFeedSync();
  if (shoprenter && r.ok) await pollSupplierOrderStatuses(new Date(), { force: true });
  await writeAudit({
    adminUserId: adminId,
    action: shoprenter ? 'integration.supplier.shoprenter_sync' : 'integration.supplier.feed_sync',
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
