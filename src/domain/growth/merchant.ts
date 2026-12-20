/**
 * Merchant Center product statuses (SPEC-GROWTH S6.7 / chapter 7): reading the Merchant API v1 `products.list`
 * response into a small, safe shape and counting it. Pure functions; the adapter and the collector are in `src/server`.
 */

export type MerchantStatus = 'approved' | 'demoted' | 'disapproved' | 'pending';
export type MerchantSeverity = 'disapproved' | 'demoted' | 'other';

export type MerchantIssue = {
  code: string;
  severity: MerchantSeverity;
  attribute: string | null;
  description: string;
  resolution: string | null;
  /** An https link to Google's help page, or null. */
  documentation: string | null;
};

export type MerchantProduct = {
  /** The feed's `g:id`, which is the SKU. */
  offerId: string;
  locale: string | null;
  status: MerchantStatus;
  issues: MerchantIssue[];
};

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
const text = (v: unknown, max = 500): string | null =>
  typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function severityOf(v: unknown): MerchantSeverity {
  const s = typeof v === 'string' ? v.toUpperCase() : '';
  return s === 'DISAPPROVED' ? 'disapproved' : s === 'DEMOTED' ? 'demoted' : 'other';
}

const httpsOnly = (v: unknown): string | null => {
  const u = text(v, 500);
  return u && /^https:\/\//i.test(u) ? u : null;
};

/** `accounts/1/products/ro~RO~SKU` → `SKU`; used when the response has no `offerId`. */
const offerFromName = (name: string | null): string | null => {
  const tail = name?.split('/').pop() ?? '';
  const id = tail.split('~').pop() ?? '';
  return id || null;
};

export function parseMerchantProducts(raw: unknown): MerchantProduct[] {
  const out: MerchantProduct[] = [];
  for (const item of list(obj(raw)?.products)) {
    const p = obj(item);
    if (!p) continue;
    const offerId = text(p.offerId, 100) ?? offerFromName(text(p.name, 300));
    if (!offerId) continue;
    const status = obj(p.productStatus);
    const issues: MerchantIssue[] = [];
    for (const i of list(status?.itemLevelIssues)) {
      const issue = obj(i);
      const code = text(issue?.code, 100);
      if (!issue || !code) continue;
      issues.push({
        code,
        severity: severityOf(issue.severity),
        attribute: text(issue.attribute, 100),
        description: text(issue.description) ?? text(issue.detail) ?? code,
        resolution: text(issue.resolution, 100),
        documentation: httpsOnly(issue.documentation),
      });
    }
    const destinations = list(status?.destinationStatuses).map(obj);
    const anyApproved = destinations.some((d) => list(d?.approvedCountries).length > 0);
    const anyDisapproved = destinations.some((d) => list(d?.disapprovedCountries).length > 0);
    const processed = !!status;
    const st: MerchantStatus = !processed
      ? 'pending'
      : issues.some((i) => i.severity === 'disapproved') || (anyDisapproved && !anyApproved)
        ? 'disapproved'
        : issues.some((i) => i.severity === 'demoted')
          ? 'demoted'
          : 'approved';
    out.push({ offerId, locale: text(p.contentLanguage, 10), status: st, issues });
  }
  return out;
}

export type MerchantSummary = {
  total: number;
  approved: number;
  demoted: number;
  disapproved: number;
  pending: number;
  /** Products Google will not show: what the "Merchant errors" anomaly rule counts. */
  productErrors: number;
};

export function summarizeMerchant(products: MerchantProduct[]): MerchantSummary {
  const s: MerchantSummary = {
    total: products.length,
    approved: 0,
    demoted: 0,
    disapproved: 0,
    pending: 0,
    productErrors: 0,
  };
  for (const p of products) s[p.status] += 1;
  s.productErrors = s.disapproved;
  return s;
}

export type MerchantMetricRow = {
  source: 'merchant';
  metric: keyof MerchantSummary;
  dims: Record<string, never>;
  dimsKey: '';
  value: number;
};

export function merchantMetricRows(s: MerchantSummary): MerchantMetricRow[] {
  return (Object.keys(s) as (keyof MerchantSummary)[]).map((metric) => ({
    source: 'merchant' as const,
    metric,
    dims: {},
    dimsKey: '' as const,
    value: s[metric],
  }));
}
