/**
 * The ad platforms behind one interface (S9.8): Google Ads (REST) and Meta Marketing API (Graph). Reading
 * (campaigns, daily performance) and the five changes of `ads-control.ts`; the caller decides whether a change may
 * run, this module only sends it. The live clients take the fetch function so unit tests drive them with a fake;
 * the mock keeps campaigns in memory. Tokens go in a header and are never part of an error message.
 */
import {
  decimalToBani,
  microsToBani,
  type AdPlatformId,
  type OpKind,
  type OpParams,
  type PerfRow,
} from '@/domain/growth/ads-control';

export type AdsErrorCode = 'unauthorized' | 'rejected' | 'unavailable' | 'not_configured';
export class AdsApiError extends Error {
  constructor(
    readonly code: AdsErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export type PlatformCampaign = {
  externalId: string;
  name: string;
  status: 'enabled' | 'paused';
  dailyBudgetBani: number | null;
  /** Google: the budget resource a budget change updates. */
  budgetRef: string | null;
};
export type AccountSnapshot = { currency: string; campaigns: PlatformCampaign[] };
export type ApplyOp = {
  kind: OpKind;
  externalCampaignId: string;
  params: OpParams;
  budgetRef: string | null;
};

export interface AdsPlatformClient {
  readonly platform: AdPlatformId;
  readonly kind: 'live' | 'mock';
  /** The account currency and its campaigns (also the connection test). */
  snapshot(): Promise<AccountSnapshot>;
  /** Daily numbers per campaign, both dates inclusive (YYYY-MM-DD). */
  performance(a: { from: string; to: string }): Promise<PerfRow[]>;
  apply(op: ApplyOp): Promise<void>;
}

type Fetch = typeof fetch;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DIGITS = /^\d{1,20}$/;

async function send(
  fetchImpl: Fetch,
  service: string,
  url: string,
  init: RequestInit,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new AdsApiError('unavailable', `${service} is not reachable`);
  }
  if (res.status === 401 || res.status === 403)
    throw new AdsApiError('unauthorized', `${service} refused the credentials`);
  if (res.status === 429 || res.status >= 500)
    throw new AdsApiError('unavailable', `${service} ${res.status}`);
  if (!res.ok) throw new AdsApiError('rejected', `${service} ${res.status}`);
  return (await res.json().catch(() => ({}))) as Record<string, unknown>;
}

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : 0;
  return Number.isFinite(n) ? n : 0;
};
const str = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';

// ---- Google Ads -----------------------------------------------------------------------------------------------

// TODO(owner-decision): Google retires API versions about once a year; keep this current (or set the env var).
const GOOGLE_ADS_VERSION = process.env.GOOGLE_ADS_API_VERSION ?? 'v21';

export type GoogleAdsConfig = {
  /** A fresh OAuth access token (the Google connection refreshes it), or null when not connected. */
  accessToken: () => Promise<string | null>;
  developerToken: string;
  customerId: string;
  /** The manager account the customer is reached through, if any. */
  loginCustomerId?: string;
};

export function createGoogleAdsClient(
  cfg: GoogleAdsConfig,
  fetchImpl: Fetch = fetch,
): AdsPlatformClient {
  const customer = cfg.customerId.replace(/-/g, '');
  const base = `https://googleads.googleapis.com/${GOOGLE_ADS_VERSION}/customers/${customer}`;

  async function post(path: string, body: unknown) {
    const token = await cfg.accessToken();
    if (!token) throw new AdsApiError('unauthorized', 'Google is not connected');
    return send(fetchImpl, 'Google Ads', `${base}/${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'developer-token': cfg.developerToken,
        ...(cfg.loginCustomerId
          ? { 'login-customer-id': cfg.loginCustomerId.replace(/-/g, '') }
          : {}),
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  }

  async function search(query: string): Promise<Record<string, unknown>[]> {
    const out: Record<string, unknown>[] = [];
    let pageToken: string | undefined;
    for (let page = 0; page < 10; page++) {
      const r = await post('googleAds:search', { query, ...(pageToken ? { pageToken } : {}) });
      out.push(...((r.results as Record<string, unknown>[] | undefined) ?? []));
      pageToken =
        typeof r.nextPageToken === 'string' && r.nextPageToken ? r.nextPageToken : undefined;
      if (!pageToken) break;
    }
    return out;
  }

  const campaignName = (id: string) => `customers/${customer}/campaigns/${id}`;

  return {
    platform: 'google_ads',
    kind: 'live',
    async snapshot() {
      const rows = await search(
        "SELECT campaign.id, campaign.name, campaign.status, campaign_budget.amount_micros, campaign_budget.resource_name, customer.currency_code FROM campaign WHERE campaign.status != 'REMOVED'",
      );
      let currency = '';
      const campaigns = rows.map((r) => {
        const c = (r.campaign ?? {}) as Record<string, unknown>;
        const b = (r.campaignBudget ?? {}) as Record<string, unknown>;
        currency = str(((r.customer ?? {}) as Record<string, unknown>).currencyCode) || currency;
        return {
          externalId: str(c.id),
          name: str(c.name),
          status: c.status === 'ENABLED' ? ('enabled' as const) : ('paused' as const),
          dailyBudgetBani: b.amountMicros === undefined ? null : microsToBani(num(b.amountMicros)),
          budgetRef: str(b.resourceName) || null,
        };
      });
      return { currency, campaigns: campaigns.filter((c) => c.externalId) };
    },
    async performance({ from, to }) {
      if (!DATE.test(from) || !DATE.test(to))
        throw new AdsApiError('rejected', 'dates must be YYYY-MM-DD');
      const rows = await search(
        `SELECT campaign.id, segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}'`,
      );
      return rows.flatMap((r): PerfRow[] => {
        const c = (r.campaign ?? {}) as Record<string, unknown>;
        const s = (r.segments ?? {}) as Record<string, unknown>;
        const m = (r.metrics ?? {}) as Record<string, unknown>;
        if (!str(c.id) || !DATE.test(str(s.date))) return [];
        return [
          {
            externalCampaignId: str(c.id),
            date: str(s.date),
            costBani: microsToBani(num(m.costMicros)),
            clicks: num(m.clicks),
            impressions: num(m.impressions),
            conversions: Math.round(num(m.conversions)),
            conversionValueBani: Math.round(num(m.conversionsValue) * 100),
          },
        ];
      });
    },
    async apply(op) {
      const id = op.externalCampaignId;
      if (!DIGITS.test(id)) throw new AdsApiError('rejected', 'bad campaign id');
      if (op.kind === 'pause' || op.kind === 'resume') {
        await post('campaigns:mutate', {
          operations: [
            {
              updateMask: 'status',
              update: {
                resourceName: campaignName(id),
                status: op.kind === 'pause' ? 'PAUSED' : 'ENABLED',
              },
            },
          ],
        });
      } else if (op.kind === 'set_budget') {
        const next = op.params.dailyBudgetBani;
        if (!op.budgetRef || next === undefined)
          throw new AdsApiError('rejected', 'the campaign budget is unknown');
        await post('campaignBudgets:mutate', {
          operations: [
            {
              updateMask: 'amount_micros',
              update: { resourceName: op.budgetRef, amountMicros: String(next * 10_000) },
            },
          ],
        });
      } else if (op.kind === 'add_negative') {
        if (!op.params.keyword) throw new AdsApiError('rejected', 'no keyword');
        await post('campaignCriteria:mutate', {
          operations: [
            {
              create: {
                campaign: campaignName(id),
                negative: true,
                keyword: { text: op.params.keyword, matchType: 'PHRASE' },
              },
            },
          ],
        });
      } else {
        const group = op.params.adGroupId ?? '';
        if (!op.params.keyword || !DIGITS.test(group))
          throw new AdsApiError('rejected', 'no keyword or ad group');
        await post('adGroupCriteria:mutate', {
          operations: [
            {
              create: {
                adGroup: `customers/${customer}/adGroups/${group}`,
                status: 'ENABLED',
                keyword: {
                  text: op.params.keyword,
                  matchType: (op.params.match ?? 'phrase').toUpperCase(),
                },
              },
            },
          ],
        });
      }
    },
  };
}

// ---- Meta -----------------------------------------------------------------------------------------------------

// TODO(owner-decision): Graph API versions are retired after about two years; keep this current (or set the env var).
const META_VERSION = process.env.META_GRAPH_VERSION ?? 'v21.0';
const GRAPH = `https://graph.facebook.com/${META_VERSION}`;

export function createMetaAdsClient(
  cfg: { accessToken: string; adAccountId: string },
  fetchImpl: Fetch = fetch,
): AdsPlatformClient {
  const account = `act_${cfg.adAccountId.replace(/^act_/, '')}`;
  const headers = (extra: Record<string, string> = {}) => ({
    authorization: `Bearer ${cfg.accessToken}`,
    ...extra,
  });
  const get = (path: string, params: Record<string, string>) =>
    send(fetchImpl, 'Meta', `${GRAPH}${path}?${new URLSearchParams(params)}`, {
      method: 'GET',
      headers: headers(),
    });
  const post = (path: string, params: Record<string, string>) =>
    send(fetchImpl, 'Meta', `${GRAPH}${path}`, {
      method: 'POST',
      headers: headers({ 'content-type': 'application/x-www-form-urlencoded' }),
      body: new URLSearchParams(params).toString(),
    });

  async function pages(path: string, params: Record<string, string>) {
    const out: Record<string, unknown>[] = [];
    let after: string | undefined;
    for (let page = 0; page < 10; page++) {
      const r = await get(path, { ...params, ...(after ? { after } : {}) });
      out.push(...((r.data as Record<string, unknown>[] | undefined) ?? []));
      const paging = r.paging as { cursors?: { after?: unknown }; next?: unknown } | undefined;
      after =
        paging?.next && typeof paging.cursors?.after === 'string'
          ? paging.cursors.after
          : undefined;
      if (!after) break;
    }
    return out;
  }

  /** The count of the purchase action, preferring the de-duplicated "omni" one. */
  const purchase = (list: unknown): number => {
    const a = (Array.isArray(list) ? list : []) as { action_type?: unknown; value?: unknown }[];
    const hit =
      a.find((x) => x.action_type === 'omni_purchase') ??
      a.find((x) => x.action_type === 'purchase');
    return hit ? num(hit.value) : 0;
  };

  return {
    platform: 'meta',
    kind: 'live',
    async snapshot() {
      const acc = await get(`/${account}`, { fields: 'currency' });
      const rows = await pages(`/${account}/campaigns`, {
        fields: 'id,name,status,daily_budget',
        limit: '200',
      });
      return {
        currency: str(acc.currency),
        campaigns: rows
          .filter((r) => str(r.id))
          .map((r) => ({
            externalId: str(r.id),
            name: str(r.name),
            status: r.status === 'ACTIVE' ? ('enabled' as const) : ('paused' as const),
            // minor units of the account currency: bani for RON
            dailyBudgetBani: r.daily_budget === undefined ? null : Math.round(num(r.daily_budget)),
            budgetRef: null,
          })),
      };
    },
    async performance({ from, to }) {
      if (!DATE.test(from) || !DATE.test(to))
        throw new AdsApiError('rejected', 'dates must be YYYY-MM-DD');
      const rows = await pages(`/${account}/insights`, {
        level: 'campaign',
        fields: 'campaign_id,spend,clicks,impressions,actions,action_values',
        time_increment: '1',
        time_range: JSON.stringify({ since: from, until: to }),
        limit: '500',
      });
      return rows.flatMap((r): PerfRow[] => {
        const date = str(r.date_start);
        const cost = decimalToBani(r.spend);
        if (!str(r.campaign_id) || !DATE.test(date) || cost === null) return [];
        return [
          {
            externalCampaignId: str(r.campaign_id),
            date,
            costBani: cost,
            clicks: num(r.clicks),
            impressions: num(r.impressions),
            conversions: Math.round(purchase(r.actions)),
            conversionValueBani: Math.round(purchase(r.action_values) * 100),
          },
        ];
      });
    },
    async apply(op) {
      if (!DIGITS.test(op.externalCampaignId)) throw new AdsApiError('rejected', 'bad campaign id');
      if (op.kind === 'pause' || op.kind === 'resume') {
        await post(`/${op.externalCampaignId}`, {
          status: op.kind === 'pause' ? 'PAUSED' : 'ACTIVE',
        });
      } else if (op.kind === 'set_budget' && op.params.dailyBudgetBani !== undefined) {
        await post(`/${op.externalCampaignId}`, {
          daily_budget: String(op.params.dailyBudgetBani),
        });
      } else {
        throw new AdsApiError('rejected', 'Meta does not support this change');
      }
    },
  };
}

// ---- mock -----------------------------------------------------------------------------------------------------

export type MockAdsClient = AdsPlatformClient & {
  /** Every change that was sent, in order. */
  readonly applied: ApplyOp[];
  readonly campaigns: PlatformCampaign[];
  performanceRows: PerfRow[];
  currency: string;
  /** Makes the next change fail with this code (once). */
  failNext: AdsErrorCode | null;
};

export function createMockAdsClient(
  platform: AdPlatformId,
  campaigns: PlatformCampaign[] = [],
): MockAdsClient {
  const c: MockAdsClient = {
    platform,
    kind: 'mock',
    applied: [],
    campaigns: campaigns.map((x) => ({ ...x })),
    performanceRows: [],
    currency: 'RON',
    failNext: null,
    async snapshot() {
      return { currency: c.currency, campaigns: c.campaigns.map((x) => ({ ...x })) };
    },
    async performance({ from, to }) {
      return c.performanceRows.filter((r) => r.date >= from && r.date <= to);
    },
    async apply(op) {
      if (c.failNext) {
        const code = c.failNext;
        c.failNext = null;
        throw new AdsApiError(code, 'mock failure');
      }
      const camp = c.campaigns.find((x) => x.externalId === op.externalCampaignId);
      if (!camp) throw new AdsApiError('rejected', 'unknown campaign');
      c.applied.push({ ...op, params: { ...op.params } });
      if (op.kind === 'pause') camp.status = 'paused';
      if (op.kind === 'resume') camp.status = 'enabled';
      if (op.kind === 'set_budget' && op.params.dailyBudgetBani !== undefined)
        camp.dailyBudgetBani = op.params.dailyBudgetBani;
    },
  };
  return c;
}
