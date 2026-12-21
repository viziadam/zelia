/**
 * Controlling running ad campaigns (S9.8). Reading is free (campaigns and their daily numbers, stored as the
 * `ads` metrics); every change is an `AdOperation` that only the owner's approval sets running, once, and that is
 * checked against the rules of `ads-control.ts` twice: when proposed and right before it is sent. The emergency
 * stop pauses everything and blocks anything that could raise spend until the owner lifts it; when the month's
 * spend reaches the cap the worker does the same by itself (pausing is the one change that can only save money).
 * Everything external goes through the injected clients, so the chain runs in unit tests with the mock.
 */
import {
  checkOperation,
  dayBaseBudget,
  isDuplicatePending,
  mayExecute,
  raisesSpend,
  roasPercent,
  type AdPlatformId,
  type OpContext,
  type OpKind,
  type OpParams,
  type OpProblem,
  type OpStatus,
  type PerfRow,
} from '@/domain/growth/ads-control';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';
import { getGoogleAccessToken } from '@/server/connectors/google/connection';
import { decryptSecret } from '@/server/crypto';
import { bucharestDay } from './gsc-run';
import {
  createGoogleAdsClient,
  createMetaAdsClient,
  createMockAdsClient,
  type AdsPlatformClient,
  type MockAdsClient,
  type PlatformCampaign,
} from './ads-platform';

export type OpRow = {
  id: string;
  platform: AdPlatformId;
  externalCampaignId: string;
  campaignName: string;
  kind: OpKind;
  params: OpParams;
  status: OpStatus;
  note: string;
  error: string | null;
  createdBy: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  appliedAt: Date | null;
  createdAt: Date;
};
export type NewOp = Pick<
  OpRow,
  'platform' | 'externalCampaignId' | 'campaignName' | 'kind' | 'params' | 'note' | 'createdBy'
>;

export interface OpStore {
  create(o: NewOp): Promise<OpRow>;
  get(id: string): Promise<OpRow | null>;
  /** Moves the operation only if it is still in `from` (so two clicks run it once); false when it was not. */
  transition(id: string, from: OpStatus, to: OpStatus, patch?: Partial<OpRow>): Promise<boolean>;
  pending(): Promise<OpRow[]>;
  recent(limit: number): Promise<OpRow[]>;
  /** Applied changes of one campaign since `since` (for the day's budget base). */
  appliedSince(platform: AdPlatformId, externalCampaignId: string, since: Date): Promise<OpRow[]>;
}

export type PerfSummaryRow = {
  platform: AdPlatformId;
  externalCampaignId: string;
  costBani: number;
  clicks: number;
  impressions: number;
  conversions: number;
  conversionValueBani: number;
};

export interface MetricsStore {
  /** Replaces one platform's rows of the days in the range. */
  replace(
    platform: AdPlatformId,
    from: string,
    to: string,
    rows: PerfRow[],
    /** Campaign names by external id, kept with the numbers so reports can map spend to our campaigns. */
    names?: Record<string, string>,
  ): Promise<void>;
  /** The platforms' summed cost from `fromDay` (YYYY-MM-DD) on. */
  spentSince(fromDay: string): Promise<number>;
  summary(fromDay: string): Promise<PerfSummaryRow[]>;
}

export interface AdsSettings {
  capBani(): Promise<number>;
  setCapBani(v: number): Promise<void>;
  stopped(): Promise<boolean>;
  setStopped(v: boolean): Promise<void>;
}

export type ControlDeps = {
  now(): Date;
  store: OpStore;
  metrics: MetricsStore;
  settings: AdsSettings;
  /** The connected platforms; one that is not connected is absent. */
  clients(): Promise<Partial<Record<AdPlatformId, AdsPlatformClient>>>;
};

export type CampaignView = PlatformCampaign & { platform: AdPlatformId };
export type Account = {
  campaigns: CampaignView[];
  /** Platforms that answered, and the ones that failed or are in another currency. */
  platforms: Partial<Record<AdPlatformId, 'ok' | 'error' | 'currency'>>;
};

const dayParts = (now: Date) => {
  const day = bucharestDay(now);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return {
    day,
    dayOfMonth: d,
    daysInMonth: new Date(Date.UTC(y, m, 0)).getUTCDate(),
    monthStart: `${day.slice(0, 7)}-01`,
  };
};

/** Campaigns of every connected platform. The shop's money is RON: an account in another currency is not used. */
export async function loadAccount(deps: ControlDeps): Promise<Account> {
  const clients = await deps.clients();
  const out: Account = { campaigns: [], platforms: {} };
  for (const [platform, client] of Object.entries(clients) as [AdPlatformId, AdsPlatformClient][]) {
    try {
      const snap = await client.snapshot();
      if (snap.currency !== 'RON') {
        out.platforms[platform] = 'currency';
        continue;
      }
      out.platforms[platform] = 'ok';
      out.campaigns.push(...snap.campaigns.map((c) => ({ ...c, platform })));
    } catch {
      out.platforms[platform] = 'error';
    }
  }
  return out;
}

async function contextFor(
  platform: AdPlatformId,
  campaign: CampaignView,
  account: Account,
  deps: ControlDeps,
): Promise<OpContext> {
  const now = deps.now();
  const p = dayParts(now);
  const dayStart = new Date(`${p.day}T00:00:00Z`);
  // a day boundary a few hours off is harmless here: the step is measured from the first change of this Bucharest day
  const applied = (
    await deps.store.appliedSince(
      platform,
      campaign.externalId,
      new Date(dayStart.getTime() - 3 * 3_600_000),
    )
  )
    .filter((o) => o.kind === 'set_budget' && o.appliedAt && bucharestDay(o.appliedAt) === p.day)
    .flatMap((o) =>
      o.appliedAt && o.params.fromBani !== undefined
        ? [{ appliedAt: o.appliedAt, fromBani: o.params.fromBani }]
        : [],
    );
  return {
    platform,
    campaign: { status: campaign.status, dailyBudgetBani: campaign.dailyBudgetBani },
    dayBaseBani: dayBaseBudget(applied, campaign.dailyBudgetBani ?? 0),
    capBani: await deps.settings.capBani(),
    spentBani: await deps.metrics.spentSince(p.monthStart),
    enabledBudgetsBani: account.campaigns
      .filter((c) => c.status === 'enabled')
      .flatMap((c) => (c.dailyBudgetBani !== null ? [c.dailyBudgetBani] : [])),
    dayOfMonth: p.dayOfMonth,
    daysInMonth: p.daysInMonth,
    stopped: await deps.settings.stopped(),
  };
}

/**
 * The rules of `checkOperation`, plus one that needs the whole account: spend may only go up when every connected
 * platform answered, because the cap covers their budgets together and a missing one would be counted as zero.
 */
function guard(
  kind: OpKind,
  params: OpParams,
  campaign: CampaignView,
  account: Account,
  ctx: OpContext,
): OpProblem | null {
  if (
    raisesSpend(
      kind,
      { status: campaign.status, dailyBudgetBani: campaign.dailyBudgetBani },
      params,
    ) &&
    Object.values(account.platforms).some((v) => v !== 'ok')
  )
    return 'account_unavailable';
  return checkOperation(kind, params, ctx);
}

export type ProposeResult =
  | { status: 'ok'; id: string }
  | { status: 'not_connected' | 'no_campaign' | 'duplicate' | 'bad_kind' }
  | { status: 'problem'; problem: OpProblem };

export async function proposeOperation(
  a: {
    platform: AdPlatformId;
    externalCampaignId: string;
    kind: OpKind;
    params: OpParams;
    note: string;
    adminId: string | null;
  },
  deps: ControlDeps,
): Promise<ProposeResult> {
  const clients = await deps.clients();
  if (!clients[a.platform]) return { status: 'not_connected' };
  // every connected platform: the monthly cap covers all of them together
  const account = await loadAccount(deps);
  const campaign = account.campaigns.find(
    (c) => c.platform === a.platform && c.externalId === a.externalCampaignId,
  );
  if (!campaign)
    return { status: account.platforms[a.platform] === 'ok' ? 'no_campaign' : 'not_connected' };
  const params: OpParams = {
    ...(a.params.dailyBudgetBani !== undefined
      ? { dailyBudgetBani: a.params.dailyBudgetBani }
      : {}),
    ...(a.params.keyword !== undefined ? { keyword: a.params.keyword } : {}),
    ...(a.params.match !== undefined ? { match: a.params.match } : {}),
    ...(a.params.adGroupId !== undefined ? { adGroupId: a.params.adGroupId } : {}),
  };
  const ctx = await contextFor(a.platform, campaign, account, deps);
  const problem = guard(a.kind, params, campaign, account, ctx);
  if (problem) return { status: 'problem', problem };
  if (a.kind === 'set_budget') params.fromBani = campaign.dailyBudgetBani ?? 0;
  const key = {
    platform: a.platform,
    externalCampaignId: a.externalCampaignId,
    kind: a.kind,
    params,
  };
  if (isDuplicatePending(await deps.store.pending(), key)) return { status: 'duplicate' };
  const row = await deps.store.create({
    platform: a.platform,
    externalCampaignId: a.externalCampaignId,
    campaignName: campaign.name,
    kind: a.kind,
    params,
    note: a.note.slice(0, 300),
    createdBy: a.adminId,
  });
  return { status: 'ok', id: row.id };
}

export type ExecuteResult =
  | { status: 'applied' }
  | { status: 'failed'; error: string }
  | { status: 'not_found' | 'not_approved' };

/** Sends an approved operation after checking the rules again against what the platform says now. */
export async function executeOperation(id: string, deps: ControlDeps): Promise<ExecuteResult> {
  const row = await deps.store.get(id);
  if (!row) return { status: 'not_found' };
  if (!mayExecute(row.status)) return { status: 'not_approved' };
  const fail = async (error: string): Promise<ExecuteResult> => {
    await deps.store.transition(id, 'approved', 'failed', { error });
    return { status: 'failed', error };
  };
  const clients = await deps.clients();
  const client = clients[row.platform];
  if (!client) return fail('not_connected');
  const account = await loadAccount({ ...deps, clients: async () => ({ [row.platform]: client }) });
  const campaign = account.campaigns.find((c) => c.externalId === row.externalCampaignId);
  if (!campaign) return fail('no_campaign');
  const ctx = await contextFor(row.platform, campaign, account, deps);
  // the day's base must not count this very change (it is not applied yet), so the context is the same as at proposal time
  const problem = guard(row.kind, row.params, campaign, account, ctx);
  if (problem) return fail(`problem:${problem}`);
  try {
    await client.apply({
      kind: row.kind,
      externalCampaignId: row.externalCampaignId,
      params: row.params,
      budgetRef: campaign.budgetRef,
    });
  } catch (e) {
    return fail(
      e instanceof Error && 'code' in e ? String((e as { code: unknown }).code) : 'error',
    );
  }
  await deps.store.transition(id, 'approved', 'applied', { appliedAt: deps.now() });
  return { status: 'applied' };
}

export type ApproveResult = ExecuteResult | { status: 'locked' };

/** The owner's approval: claims the operation (so it can only run once) and runs it. */
export async function approveOperation(
  id: string,
  adminId: string,
  deps: ControlDeps,
): Promise<ApproveResult> {
  const row = await deps.store.get(id);
  if (!row) return { status: 'not_found' };
  const claimed = await deps.store.transition(id, 'pending', 'approved', {
    approvedBy: adminId,
    approvedAt: deps.now(),
  });
  if (!claimed) return { status: 'locked' };
  return executeOperation(id, deps);
}

export async function rejectOperation(id: string, deps: ControlDeps): Promise<'ok' | 'locked'> {
  return (await deps.store.transition(id, 'pending', 'rejected')) ? 'ok' : 'locked';
}

export type StopResult = { paused: number; failed: number };

/**
 * Turns the emergency stop on and pauses every enabled campaign. The owner's click (or the cap reached) is the
 * approval; each pause is recorded as an applied operation.
 */
export async function emergencyStop(
  by: string | null,
  deps: ControlDeps,
  note = 'emergency_stop',
): Promise<StopResult> {
  await deps.settings.setStopped(true);
  const account = await loadAccount(deps);
  const clients = await deps.clients();
  let paused = 0;
  let failed = 0;
  for (const c of account.campaigns.filter((x) => x.status === 'enabled')) {
    const row = await deps.store.create({
      platform: c.platform,
      externalCampaignId: c.externalId,
      campaignName: c.name,
      kind: 'pause',
      params: {},
      note,
      createdBy: by,
    });
    await deps.store.transition(row.id, 'pending', 'approved', {
      approvedBy: by,
      approvedAt: deps.now(),
    });
    try {
      await clients[c.platform]!.apply({
        kind: 'pause',
        externalCampaignId: c.externalId,
        params: {},
        budgetRef: c.budgetRef,
      });
      await deps.store.transition(row.id, 'approved', 'applied', { appliedAt: deps.now() });
      paused++;
    } catch {
      await deps.store.transition(row.id, 'approved', 'failed', { error: 'pause_failed' });
      failed++;
    }
  }
  return { paused, failed };
}

/** Lifts the emergency stop. Campaigns stay paused: starting them again is an approved `resume`. */
export async function liftStop(deps: ControlDeps): Promise<void> {
  await deps.settings.setStopped(false);
}

/** The worker's check: the month's spend has reached the cap → stop everything (once). */
export async function enforceCap(
  deps: ControlDeps,
): Promise<'off' | 'ok' | 'stopped' | 'already_stopped'> {
  const cap = await deps.settings.capBani();
  if (!(cap > 0)) return 'off';
  if (await deps.settings.stopped()) return 'already_stopped';
  const spent = await deps.metrics.spentSince(dayParts(deps.now()).monthStart);
  if (spent < cap) return 'ok';
  await emergencyStop(null, deps, 'cap_reached');
  return 'stopped';
}

/** Reads the last `days` days of numbers of every connected platform into the `ads` metrics. */
export async function collectPerformance(
  deps: ControlDeps,
  days = 7,
): Promise<{ rows: number; failed: AdPlatformId[] }> {
  const clients = await deps.clients();
  const to = bucharestDay(deps.now());
  const from = bucharestDay(new Date(deps.now().getTime() - (days - 1) * 86_400_000));
  let rows = 0;
  const failed: AdPlatformId[] = [];
  for (const [platform, client] of Object.entries(clients) as [AdPlatformId, AdsPlatformClient][]) {
    try {
      const snap = await client.snapshot();
      if (snap.currency !== 'RON') {
        failed.push(platform);
        continue;
      }
      const data = await client.performance({ from, to });
      await deps.metrics.replace(
        platform,
        from,
        to,
        data,
        Object.fromEntries(snap.campaigns.map((c) => [c.externalId, c.name])),
      );
      rows += data.length;
    } catch {
      failed.push(platform);
    }
  }
  return { rows, failed };
}

export type CampaignPerf = PerfSummaryRow & { roas: number | null };

/** The last `days` days per campaign, with the return on ad spend. */
export async function performanceByCampaign(
  deps: ControlDeps,
  days: number,
): Promise<CampaignPerf[]> {
  const from = bucharestDay(new Date(deps.now().getTime() - (days - 1) * 86_400_000));
  return (await deps.metrics.summary(from)).map((r) => ({
    ...r,
    roas: roasPercent(r.conversionValueBani, r.costBani),
  }));
}

// ---- live wiring ----------------------------------------------------------------------------------------------

const toOp = (r: Prisma.AdOperationGetPayload<object>): OpRow => ({
  id: r.id,
  platform: r.platform as AdPlatformId,
  externalCampaignId: r.externalCampaignId,
  campaignName: r.campaignName,
  kind: r.kind as OpKind,
  params: (r.params ?? {}) as OpParams,
  status: r.status as OpStatus,
  note: r.note,
  error: r.error,
  createdBy: r.createdBy,
  approvedBy: r.approvedBy,
  approvedAt: r.approvedAt,
  appliedAt: r.appliedAt,
  createdAt: r.createdAt,
});

export const prismaOpStore: OpStore = {
  async create(o) {
    return toOp(
      await prisma.adOperation.create({
        data: { ...o, params: o.params as Prisma.InputJsonValue },
      }),
    );
  },
  async get(id) {
    const r = await prisma.adOperation.findUnique({ where: { id } });
    return r ? toOp(r) : null;
  },
  async transition(id, from, to, patch = {}) {
    const r = await prisma.adOperation.updateMany({
      where: { id, status: from },
      data: {
        status: to,
        ...(patch.error !== undefined ? { error: patch.error } : {}),
        ...(patch.approvedBy !== undefined ? { approvedBy: patch.approvedBy } : {}),
        ...(patch.approvedAt !== undefined ? { approvedAt: patch.approvedAt } : {}),
        ...(patch.appliedAt !== undefined ? { appliedAt: patch.appliedAt } : {}),
      },
    });
    return r.count === 1;
  },
  async pending() {
    return (
      await prisma.adOperation.findMany({
        where: { status: 'pending' },
        orderBy: { createdAt: 'asc' },
      })
    ).map(toOp);
  },
  async recent(limit) {
    return (await prisma.adOperation.findMany({ orderBy: { createdAt: 'desc' }, take: limit })).map(
      toOp,
    );
  },
  async appliedSince(platform, externalCampaignId, since) {
    return (
      await prisma.adOperation.findMany({
        where: { platform, externalCampaignId, status: 'applied', appliedAt: { gte: since } },
        orderBy: { appliedAt: 'asc' },
      })
    ).map(toOp);
  },
};

const METRICS: [keyof Omit<PerfRow, 'externalCampaignId' | 'date'>, string][] = [
  ['costBani', 'cost_bani'],
  ['clicks', 'clicks'],
  ['impressions', 'impressions'],
  ['conversions', 'conversions'],
  ['conversionValueBani', 'conversion_value_bani'],
];
const dayDate = (day: string) => new Date(`${day}T00:00:00Z`);

export const prismaMetricsStore: MetricsStore = {
  async replace(platform, from, to, rows, names = {}) {
    await prisma.$transaction(async (tx) => {
      await tx.metricDaily.deleteMany({
        where: {
          source: 'ads',
          dimsKey: { startsWith: `platform=${platform}|` },
          date: { gte: dayDate(from), lte: dayDate(to) },
        },
      });
      await tx.metricDaily.createMany({
        data: rows.flatMap((r) =>
          METRICS.map(([field, metric]) => ({
            date: dayDate(r.date),
            source: 'ads',
            metric,
            dims: {
              platform,
              campaign: r.externalCampaignId,
              ...(names[r.externalCampaignId] ? { name: names[r.externalCampaignId] } : {}),
            },
            dimsKey: `platform=${platform}|campaign=${r.externalCampaignId}`,
            value: BigInt(Math.round(r[field])),
          })),
        ),
        skipDuplicates: true,
      });
    });
  },
  async spentSince(fromDay) {
    const r = await prisma.metricDaily.aggregate({
      where: { source: 'ads', metric: 'cost_bani', date: { gte: dayDate(fromDay) } },
      _sum: { value: true },
    });
    return Number(r._sum.value ?? 0);
  },
  async summary(fromDay) {
    const rows = await prisma.metricDaily.groupBy({
      by: ['dimsKey', 'metric'],
      where: { source: 'ads', date: { gte: dayDate(fromDay) } },
      _sum: { value: true },
    });
    const by = new Map<string, PerfSummaryRow>();
    for (const r of rows) {
      const m = /^platform=(google_ads|meta)\|campaign=(.+)$/.exec(r.dimsKey);
      if (!m) continue;
      const row =
        by.get(r.dimsKey) ??
        ({
          platform: m[1] as AdPlatformId,
          externalCampaignId: m[2]!,
          costBani: 0,
          clicks: 0,
          impressions: 0,
          conversions: 0,
          conversionValueBani: 0,
        } satisfies PerfSummaryRow);
      const field = METRICS.find(([, metric]) => metric === r.metric)?.[0];
      if (field) row[field] = Number(r._sum.value ?? 0);
      by.set(r.dimsKey, row);
    }
    return [...by.values()].sort((a, b) => b.costBani - a.costBani);
  },
};

const CAP_KEY = 'growth.ads.capBani';
const STOP_KEY = 'growth.ads.stopped';
const setting = async (key: string, value: Prisma.InputJsonValue) => {
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
};

export const prismaAdsSettings: AdsSettings = {
  async capBani() {
    const v = (await prisma.setting.findUnique({ where: { key: CAP_KEY } }))?.value;
    return typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0;
  },
  setCapBani: (v) => setting(CAP_KEY, v),
  async stopped() {
    return (await prisma.setting.findUnique({ where: { key: STOP_KEY } }))?.value === true;
  },
  setStopped: (v) => setting(STOP_KEY, v),
};

// ---- the connections ------------------------------------------------------------------------------------------

type Secrets = { googleDeveloperToken?: string; metaAccessToken?: string };
export type AdsConfig = {
  googleCustomerId: string;
  googleLoginCustomerId: string;
  metaAdAccountId: string;
};

function open(sealed: string | null | undefined): Secrets {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    const s = (k: string) =>
      typeof raw[k] === 'string' && raw[k] ? (raw[k] as string) : undefined;
    return {
      googleDeveloperToken: s('googleDeveloperToken'),
      metaAccessToken: s('metaAccessToken'),
    };
  } catch {
    return {};
  }
}

export const adsMockEnabled = (): boolean =>
  process.env.ADS_MOCK === '1' && process.env.NODE_ENV !== 'production';

// On globalThis: the dev server may load this module once for pages and once for server actions.
const g = globalThis as { __adsMocks?: Partial<Record<AdPlatformId, MockAdsClient>> };
const mocks: Partial<Record<AdPlatformId, MockAdsClient>> = (g.__adsMocks ??= {});
/** The shared in-memory clients of `ADS_MOCK=1` (development, e2e, screenshots). */
export function sharedMockAds(platform: AdPlatformId): MockAdsClient {
  if (!mocks[platform]) {
    const day = (n: number) => bucharestDay(new Date(Date.now() - n * 86_400_000));
    const m = createMockAdsClient(
      platform,
      platform === 'google_ads'
        ? [
            {
              externalId: '1001',
              name: 'Primăvara 2031 – Search RO',
              status: 'enabled',
              dailyBudgetBani: 5000,
              budgetRef: 'customers/1/campaignBudgets/1',
            },
            {
              externalId: '1002',
              name: 'Primăvara 2031 – PMax RO',
              status: 'paused',
              dailyBudgetBani: 8000,
              budgetRef: 'customers/1/campaignBudgets/2',
            },
          ]
        : [
            {
              externalId: '2001',
              name: 'Primăvara 2031 – Meta RO',
              status: 'enabled',
              dailyBudgetBani: 3000,
              budgetRef: null,
            },
          ],
    );
    m.performanceRows = m.campaigns.flatMap((c, i) =>
      [1, 2, 3, 4, 5, 6, 7].map((n) => ({
        externalCampaignId: c.externalId,
        date: day(n),
        costBani: c.status === 'enabled' ? 3000 + n * 100 + i * 50 : 0,
        clicks: c.status === 'enabled' ? 40 + n : 0,
        impressions: c.status === 'enabled' ? 1200 + n * 10 : 0,
        conversions: c.status === 'enabled' ? 1 : 0,
        conversionValueBani: c.status === 'enabled' ? 12_000 : 0,
      })),
    );
    mocks[platform] = m;
  }
  return mocks[platform]!;
}
export function resetSharedMockAds(): void {
  delete mocks.google_ads;
  delete mocks.meta;
}

export async function getAdsConfig(): Promise<
  AdsConfig & { googleTokenSet: boolean; metaTokenSet: boolean }
> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'ADS' } });
  const c = (row?.config ?? {}) as Partial<AdsConfig>;
  const s = open(row?.encryptedCredentials);
  return {
    googleCustomerId: typeof c.googleCustomerId === 'string' ? c.googleCustomerId : '',
    googleLoginCustomerId:
      typeof c.googleLoginCustomerId === 'string' ? c.googleLoginCustomerId : '',
    metaAdAccountId: typeof c.metaAdAccountId === 'string' ? c.metaAdAccountId : '',
    googleTokenSet: s.googleDeveloperToken !== undefined,
    metaTokenSet: s.metaAccessToken !== undefined,
  };
}

/** The clients of whatever is configured: no developer token, customer id or token means that platform is absent. */
export async function liveClients(): Promise<Partial<Record<AdPlatformId, AdsPlatformClient>>> {
  if (adsMockEnabled())
    return { google_ads: sharedMockAds('google_ads'), meta: sharedMockAds('meta') };
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'ADS' } });
  const c = (row?.config ?? {}) as Partial<AdsConfig>;
  const s = open(row?.encryptedCredentials);
  const out: Partial<Record<AdPlatformId, AdsPlatformClient>> = {};
  if (s.googleDeveloperToken && c.googleCustomerId)
    out.google_ads = createGoogleAdsClient({
      accessToken: () => getGoogleAccessToken(),
      developerToken: s.googleDeveloperToken,
      customerId: c.googleCustomerId,
      loginCustomerId: c.googleLoginCustomerId || undefined,
    });
  if (s.metaAccessToken && c.metaAdAccountId)
    out.meta = createMetaAdsClient({
      accessToken: s.metaAccessToken,
      adAccountId: c.metaAdAccountId,
    });
  return out;
}

export function liveControlDeps(): ControlDeps {
  return {
    now: () => new Date(),
    store: prismaOpStore,
    metrics: prismaMetricsStore,
    settings: prismaAdsSettings,
    clients: liveClients,
  };
}
