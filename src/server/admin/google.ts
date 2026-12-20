import { validateSelection, type GoogleSelection, type GoogleStatus } from '@/domain/growth/google';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { absoluteUrl } from '@/server/email/send-account-email';
import { GoogleApiError, getGoogleApi, googleMockEnabled } from '@/server/connectors/google';
import {
  getGoogleAccessToken,
  getGoogleSetup,
  loadGoogleChoices,
  saveGoogleClient,
  saveGoogleSelection,
  type GoogleChoices,
} from '@/server/connectors/google/connection';
import { searchDataStatus } from '@/server/growth/gsc-store';
import { runGscCollection } from '@/server/growth/gsc-run';
import { ga4DataStatus } from '@/server/growth/ga4-store';
import { runGa4Collection } from '@/server/growth/ga4-run';
import { ensureGoogleConnection, recordRun } from '@/server/suppliers/runs';

export type GoogleView = {
  status: GoogleStatus;
  clientSource: 'admin' | 'env' | null;
  /** The client id is not a secret; the client secret is never sent to the page. */
  clientId: string;
  email: string | null;
  connectedAt: string | null;
  selection: GoogleSelection;
  choices: GoogleChoices | null;
  redirectUri: string;
  mock: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  /** What the Search Console collector has stored so far (S6.2). */
  search: {
    rows: number;
    firstDay: string | null;
    lastDay: string | null;
    lastRunAt: string | null;
    lastRunStopped: string | null;
  };
  /** What the GA4 collector has stored so far (S6.3). */
  ga4: {
    rows: number;
    firstDay: string | null;
    lastDay: string | null;
    lastRunAt: string | null;
    lastRunStopped: string | null;
  };
};

export async function getGoogleView(): Promise<GoogleView> {
  const setup = await getGoogleSetup();
  const connected = !!setup.secrets.refreshToken;
  const lastRun = await prisma.integrationRun.findFirst({
    where: { job: 'gsc-collect', connection: { type: 'GOOGLE' } },
    orderBy: { startedAt: 'desc' },
  });
  const stopped = (lastRun?.stats as { stopped?: unknown } | null)?.stopped;
  const lastGa4 = await prisma.integrationRun.findFirst({
    where: { job: 'ga4-collect', connection: { type: 'GOOGLE' } },
    orderBy: { startedAt: 'desc' },
  });
  const ga4Stopped = (lastGa4?.stats as { stopped?: unknown } | null)?.stopped;
  return {
    status: setup.status,
    clientSource: setup.clientSource,
    clientId: setup.client?.clientId ?? '',
    email: setup.config.email,
    connectedAt: setup.config.connectedAt,
    selection: setup.config.selection,
    choices: connected ? await loadGoogleChoices() : null,
    redirectUri: await absoluteUrl('/api/google/callback'),
    mock: googleMockEnabled(),
    lastTestAt: setup.lastTestAt?.toISOString() ?? null,
    lastTestOk: setup.lastTestOk,
    search: {
      ...(await searchDataStatus()),
      lastRunAt: lastRun?.startedAt.toISOString() ?? null,
      lastRunStopped: typeof stopped === 'string' ? stopped : null,
    },
    ga4: {
      ...(await ga4DataStatus()),
      lastRunAt: lastGa4?.startedAt.toISOString() ?? null,
      lastRunStopped: typeof ga4Stopped === 'string' ? ga4Stopped : null,
    },
  };
}

export type CollectNowResult =
  { ok: true; days: number; rows: number; stopped: string | null } | { ok: false; code: string };

export async function collectSearchNow(adminId: string): Promise<CollectNowResult> {
  const r = await runGscCollection();
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.google.gsc_collect',
    entityType: 'IntegrationConnection',
    after: r.ok ? { days: r.days, rows: r.rows, stopped: r.stopped } : { code: r.code },
  });
  return r.ok ? { ok: true, days: r.days, rows: r.rows, stopped: r.stopped } : r;
}

type Errors = { ok: false; errors: Record<string, string> };

export async function saveGoogleClientFromAdmin(
  adminId: string,
  input: { clientId: string; clientSecret: string },
): Promise<{ ok: true } | Errors> {
  const r = await saveGoogleClient(input);
  if (!r.ok) return r;
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.google.client',
    entityType: 'IntegrationConnection',
    after: { clientId: input.clientId.trim() },
  });
  return { ok: true };
}

export async function saveGoogleSelectionFromAdmin(
  adminId: string,
  input: GoogleSelection,
): Promise<{ ok: true } | Errors> {
  const choices = await loadGoogleChoices();
  // A list Google refused to give is unknown, not empty: only check against lists that were really read.
  const v = validateSelection(input, {
    sites: choices && !choices.failed.includes('sites') ? choices.sites : undefined,
    ga4: choices && !choices.failed.includes('ga4') ? choices.ga4.map((p) => p.id) : undefined,
    merchant:
      choices && !choices.failed.includes('merchant')
        ? choices.merchant.map((m) => m.id)
        : undefined,
  });
  if (!v.ok) return v;
  const before = (await getGoogleSetup()).config.selection;
  await saveGoogleSelection(v.data);
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.google.select',
    entityType: 'IntegrationConnection',
    before,
    after: v.data,
  });
  return { ok: true };
}

/** "Connection OK": a token can be had and Google answers for the account and the Search Console list. */
export async function testGoogleConnection(
  adminId: string,
): Promise<{ ok: boolean; detail: string }> {
  let result: { ok: boolean; detail: string };
  try {
    const token = await getGoogleAccessToken();
    if (!token) result = { ok: false, detail: 'not_connected' };
    else {
      const api = getGoogleApi();
      await api.userEmail(token);
      await api.listSites(token);
      result = { ok: true, detail: 'ok' };
    }
  } catch (e) {
    result = { ok: false, detail: e instanceof GoogleApiError ? e.code : 'error' };
  }
  await ensureGoogleConnection();
  await prisma.integrationConnection.update({
    where: { type: 'GOOGLE' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    connection: 'GOOGLE',
    job: 'test-connection',
    ok: result.ok,
    stats: { detail: result.detail },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.google.test',
    entityType: 'IntegrationConnection',
    after: { ok: result.ok, detail: result.detail },
  });
  return result;
}

export type CollectGa4Result =
  { ok: true; rows: number; stopped: string | null } | { ok: false; code: string };

export async function collectGa4Now(adminId: string): Promise<CollectGa4Result> {
  const r = await runGa4Collection();
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.google.ga4_collect',
    entityType: 'IntegrationConnection',
    after: r.ok ? { rows: r.rows, stopped: r.stopped } : { code: r.code },
  });
  return r.ok ? { ok: true, rows: r.rows, stopped: r.stopped } : r;
}
