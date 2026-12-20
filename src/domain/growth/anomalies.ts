/**
 * Anomaly rules for the morning summary (SPEC-GROWTH S6.6): plain comparisons of numbers the shop already
 * has, no AI. Every rule stays quiet when its data is missing or too small to judge. Pure functions.
 */
import { rateMetric, type Rating, type RumMetric } from '../rum';

export type AnomalyRule =
  | 'clicks_drop'
  | 'indexed_drop'
  | 'cwv_worse'
  | 'merchant_errors'
  | 'feed_problems'
  | 'campaign_roas';
export type AnomalySeverity = 'warning' | 'critical';
export type Anomaly = {
  rule: AnomalyRule;
  severity: AnomalySeverity;
  /** The numbers behind the finding, for the message. */
  data: Record<string, number | string>;
};

export type AnomalySettings = {
  /** Organic clicks: percent fall (7 days vs the 7 before) that is flagged / critical. */
  clicksDropPercent: number;
  clicksCriticalPercent: number;
  /** The previous period needs at least this many clicks for the comparison to mean anything. */
  clicksMinPrevious: number;
  indexedDropPercent: number;
  indexedMinPrevious: number;
  /** Fewer samples per period than this and the vitals are not compared. */
  cwvMinSamples: number;
  /** A campaign is judged once it has spent this much (bani); ROAS below `roasMinPercent` (200 = 2.0) is flagged. */
  campaignMinSpendBani: number;
  roasMinPercent: number;
};

export const ANOMALY_DEFAULTS: AnomalySettings = {
  clicksDropPercent: 30,
  clicksCriticalPercent: 50,
  clicksMinPrevious: 50,
  indexedDropPercent: 10,
  indexedMinPrevious: 20,
  cwvMinSamples: 50,
  campaignMinSpendBani: 5_000,
  roasMinPercent: 200,
};

export type AnomalyInput = {
  clicks: { current: number; previous: number };
  /** RUM p75 per metric (stored units) for the last 7 days and the 7 before; `samples` is the smaller sample count. */
  cwv: {
    current: Partial<Record<RumMetric, number>>;
    previous: Partial<Record<RumMetric, number>>;
    samples: number;
  };
  /** Indexed pages now and a week ago; null while nothing measures them. */
  indexedPages: { current: number | null; previous: number | null };
  /** Open Merchant Center product errors; null while the Merchant connection is not set up. */
  merchantErrors: number | null;
  /** Products kept out of the product feeds because of a problem; null while the feeds are off. */
  feedProblems: number | null;
  campaigns: { name: string; spendBani: number; revenueBani: number }[];
};

const RANK: Record<Rating, number> = { good: 0, 'needs-improvement': 1, poor: 2 };
const METRICS: RumMetric[] = ['LCP', 'INP', 'CLS'];

const dropPercent = (current: number, previous: number) =>
  Math.round(((previous - current) / previous) * 100);

export function evaluateAnomalies(
  input: AnomalyInput,
  s: AnomalySettings = ANOMALY_DEFAULTS,
): Anomaly[] {
  const out: Anomaly[] = [];

  const { current: c, previous: p } = input.clicks;
  if (p >= s.clicksMinPrevious) {
    const drop = dropPercent(c, p);
    if (drop >= s.clicksDropPercent)
      out.push({
        rule: 'clicks_drop',
        severity: drop >= s.clicksCriticalPercent ? 'critical' : 'warning',
        data: { current: c, previous: p, percent: drop },
      });
  }

  const ic = input.indexedPages.current;
  const ip = input.indexedPages.previous;
  if (ic !== null && ip !== null && ip >= s.indexedMinPrevious) {
    const drop = dropPercent(ic, ip);
    if (drop >= s.indexedDropPercent)
      out.push({
        rule: 'indexed_drop',
        severity: 'warning',
        data: { current: ic, previous: ip, percent: drop },
      });
  }

  if (input.cwv.samples >= s.cwvMinSamples)
    for (const m of METRICS) {
      const now = input.cwv.current[m];
      const before = input.cwv.previous[m];
      if (now === undefined || before === undefined) continue;
      const rating = rateMetric(m, now);
      if (RANK[rating] > RANK[rateMetric(m, before)])
        out.push({
          rule: 'cwv_worse',
          severity: rating === 'poor' ? 'critical' : 'warning',
          data: { metric: m, rating, current: now, previous: before },
        });
    }

  if (input.merchantErrors !== null && input.merchantErrors > 0)
    out.push({
      rule: 'merchant_errors',
      severity: 'warning',
      data: { count: input.merchantErrors },
    });

  if (input.feedProblems !== null && input.feedProblems > 0)
    out.push({ rule: 'feed_problems', severity: 'warning', data: { count: input.feedProblems } });

  for (const camp of input.campaigns) {
    if (camp.spendBani < s.campaignMinSpendBani) continue;
    const roas = Math.round((camp.revenueBani * 100) / camp.spendBani);
    if (roas < s.roasMinPercent)
      out.push({
        rule: 'campaign_roas',
        severity: 'warning',
        data: { name: camp.name, roasPercent: roas, minPercent: s.roasMinPercent },
      });
  }

  // Critical first; the order of the rules is kept inside a severity.
  return out
    .map((a, i) => ({ a, i }))
    .sort(
      (x, y) =>
        Number(y.a.severity === 'critical') - Number(x.a.severity === 'critical') || x.i - y.i,
    )
    .map((x) => x.a);
}
