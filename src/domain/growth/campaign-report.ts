/**
 * Campaign report (SPEC-GROWTH S9.9): what each campaign earned (own orders, tagged with its UTM name) against what
 * it cost (ad platform spend), per channel. Pure functions; money is integer bani, ROAS a whole percent.
 */
import { roasPercent } from './ads-control';

export const REPORT_CHANNELS = ['email', 'social', 'ads_google', 'ads_meta', 'other'] as const;
export type ReportChannel = (typeof REPORT_CHANNELS)[number];

export type ReportOrder = {
  utmCampaign: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  /** The classified channel of the visit (`organic | paid | email | social | direct | referral`). */
  channel: string | null;
  status: string;
  totalBani: number;
  refundedBani: number;
};
export type ReportAdCost = {
  platform: 'google_ads' | 'meta';
  campaignName: string;
  costBani: number;
  clicks: number;
  conversions: number;
};
export type ReportCampaign = {
  id: string;
  name: string;
  utmCampaign: string;
  budgetBani: number | null;
};

const META_SOURCES = new Set(['facebook', 'fb', 'instagram', 'ig', 'meta']);

/** The channel an order is credited to: paid traffic is split by network, anything else tagged is "other". */
export function classifyReportChannel(o: {
  channel: string | null;
  utmSource: string | null;
  utmMedium: string | null;
}): ReportChannel {
  if (o.channel === 'email') return 'email';
  if (o.channel === 'social') return 'social';
  if (o.channel === 'paid') {
    const source = (o.utmSource ?? '').toLowerCase();
    if (META_SOURCES.has(source)) return 'ads_meta';
    if (source === 'google') return 'ads_google';
  }
  return 'other';
}

const NO_REVENUE = new Set(['CANCELLED', 'REFUNDED', 'AWAITING_PAYMENT']);
/** Cancelled, fully refunded and still unpaid orders earned nothing. */
export const countsAsRevenue = (status: string): boolean => !NO_REVENUE.has(status);

/** The order's revenue: its total less what was refunded, never negative. */
export function orderRevenue(
  o: Pick<ReportOrder, 'status' | 'totalBani' | 'refundedBani'>,
): number {
  if (!countsAsRevenue(o.status)) return 0;
  return Math.max(0, o.totalBani - Math.max(0, o.refundedBani));
}

/** The campaign whose UTM name equals `utm` or is the start of it (`name-` prefix); the longest name wins. */
export function matchCampaign<T extends { utmCampaign: string }>(
  utm: string | null,
  campaigns: readonly T[],
): T | null {
  const v = (utm ?? '').trim().toLowerCase();
  if (!v) return null;
  let best: T | null = null;
  for (const c of campaigns) {
    const name = c.utmCampaign.trim().toLowerCase();
    if (!name) continue;
    if (v === name || v.startsWith(`${name}-`))
      if (!best || name.length > best.utmCampaign.length) best = c;
  }
  return best;
}

/** A URL-safe name from an ad platform's campaign name (the same rule the ad proposals use for `utm_campaign`). */
export const utmSlug = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

/** `YYYY-MM` → the first day, the first day of the next month and the last day (all `YYYY-MM-DD`). */
export function monthRange(month: string): { from: string; to: string; last: string } | null {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const ymd = (d: Date) => d.toISOString().slice(0, 10);
  return {
    from: `${m[1]}-${m[2]}-01`,
    to: ymd(new Date(Date.UTC(y, mo, 1))),
    last: ymd(new Date(Date.UTC(y, mo, 0))),
  };
}

export type ChannelLine = {
  channel: ReportChannel;
  orders: number;
  revenueBani: number;
  costBani: number;
  /** Revenue ÷ cost in percent; only where the channel has a cost. */
  roas: number | null;
};
export type CampaignLine = {
  campaign: ReportCampaign;
  channels: ChannelLine[];
  orders: number;
  revenueBani: number;
  costBani: number;
  /** Ad-channel revenue ÷ ad cost, percent. */
  roas: number | null;
};
export type Report = {
  campaigns: CampaignLine[];
  /** Tagged with a campaign name we do not have, and ad spend of platform campaigns we cannot map. */
  unassigned: { orders: number; revenueBani: number; costBani: number };
  /** Orders without any campaign tag: not part of the report's totals. */
  untagged: { orders: number; revenueBani: number };
  /** All campaigns together (assigned and unassigned), per channel. */
  channels: ChannelLine[];
  totals: { orders: number; revenueBani: number; costBani: number; roas: number | null };
};

type Acc = { orders: number; revenueBani: number; costBani: number };
const blank = (): Acc => ({ orders: 0, revenueBani: 0, costBani: 0 });
const ADS: readonly ReportChannel[] = ['ads_google', 'ads_meta'];
const COST_CHANNEL = { google_ads: 'ads_google', meta: 'ads_meta' } as const;

function lines(m: Map<ReportChannel, Acc>): ChannelLine[] {
  return REPORT_CHANNELS.filter((c) => m.has(c)).map((channel) => {
    const a = m.get(channel)!;
    return { channel, ...a, roas: a.costBani > 0 ? roasPercent(a.revenueBani, a.costBani) : null };
  });
}
const adRoas = (m: Map<ReportChannel, Acc>): number | null => {
  let revenue = 0;
  let cost = 0;
  for (const c of ADS) {
    revenue += m.get(c)?.revenueBani ?? 0;
    cost += m.get(c)?.costBani ?? 0;
  }
  return roasPercent(revenue, cost);
};

export function buildReport(a: {
  orders: readonly ReportOrder[];
  costs: readonly ReportAdCost[];
  campaigns: readonly ReportCampaign[];
}): Report {
  const per = new Map<string, Map<ReportChannel, Acc>>();
  const all = new Map<ReportChannel, Acc>();
  const unassigned = blank();
  const untagged = { orders: 0, revenueBani: 0 };
  const add = (m: Map<ReportChannel, Acc>, ch: ReportChannel, f: (x: Acc) => void) => {
    const x = m.get(ch) ?? blank();
    f(x);
    m.set(ch, x);
  };

  for (const o of a.orders) {
    const revenue = orderRevenue(o);
    if (!countsAsRevenue(o.status)) continue;
    if (!o.utmCampaign) {
      untagged.orders++;
      untagged.revenueBani += revenue;
      continue;
    }
    const ch = classifyReportChannel(o);
    const c = matchCampaign(o.utmCampaign, a.campaigns);
    const book = (x: Acc) => {
      x.orders++;
      x.revenueBani += revenue;
    };
    add(all, ch, book);
    if (c) {
      if (!per.has(c.id)) per.set(c.id, new Map());
      add(per.get(c.id)!, ch, book);
    } else {
      book(unassigned);
    }
  }
  for (const k of a.costs) {
    const ch = COST_CHANNEL[k.platform];
    const c = matchCampaign(utmSlug(k.campaignName), a.campaigns);
    const book = (x: Acc) => {
      x.costBani += k.costBani;
    };
    add(all, ch, book);
    if (c) {
      if (!per.has(c.id)) per.set(c.id, new Map());
      add(per.get(c.id)!, ch, book);
    } else {
      book(unassigned);
    }
  }

  const campaigns: CampaignLine[] = a.campaigns
    .filter((c) => per.has(c.id))
    .map((campaign) => {
      const m = per.get(campaign.id)!;
      const ls = lines(m);
      return {
        campaign,
        channels: ls,
        orders: ls.reduce((s, l) => s + l.orders, 0),
        revenueBani: ls.reduce((s, l) => s + l.revenueBani, 0),
        costBani: ls.reduce((s, l) => s + l.costBani, 0),
        roas: adRoas(m),
      };
    })
    .sort(
      (x, y) => y.revenueBani - x.revenueBani || x.campaign.name.localeCompare(y.campaign.name),
    );

  const channels = lines(all);
  return {
    campaigns,
    unassigned,
    untagged,
    channels,
    totals: {
      orders: channels.reduce((s, l) => s + l.orders, 0),
      revenueBani: channels.reduce((s, l) => s + l.revenueBani, 0),
      costBani: channels.reduce((s, l) => s + l.costBani, 0),
      roas: adRoas(all),
    },
  };
}

/** What the monthly AI review sees: aggregated numbers and campaign names only, never an order or a person. */
export type ReviewFacts = {
  month: string;
  orders: number;
  revenueBani: number;
  costBani: number;
  roas: number | null;
  channels: ChannelLine[];
  campaigns: {
    name: string;
    orders: number;
    revenueBani: number;
    costBani: number;
    roas: number | null;
  }[];
};

export function reviewFacts(month: string, r: Report): ReviewFacts {
  return {
    month,
    orders: r.totals.orders,
    revenueBani: r.totals.revenueBani,
    costBani: r.totals.costBani,
    roas: r.totals.roas,
    channels: r.channels,
    campaigns: r.campaigns.slice(0, 5).map((c) => ({
      name: c.campaign.name,
      orders: c.orders,
      revenueBani: c.revenueBani,
      costBani: c.costBani,
      roas: c.roas,
    })),
  };
}

/** A month without any order or cost has nothing to learn from. */
export const reviewable = (r: Report): boolean => r.totals.orders > 0 || r.totals.costBani > 0;
