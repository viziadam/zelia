import {
  merchantMetricRows,
  parseMerchantProducts,
  summarizeMerchant,
  type MerchantMetricRow,
  type MerchantProduct,
  type MerchantSummary,
} from '@/domain/growth/merchant';
import { GoogleApiError } from '@/server/connectors/google';
import type { MerchantApi } from '@/server/connectors/merchant';

/** Up to 10 000 products (40 pages of 250); more than the shop will ever list. */
const MAX_PAGES = 40;
/** The list of products with problems kept for the admin page. */
export const SNAPSHOT_LIMIT = 500;

export type MerchantSnapshot = {
  day: string;
  summary: MerchantSummary;
  /** Only the products that have an issue or are not approved. */
  products: MerchantProduct[];
};

export interface MerchantStore {
  /** Replaces the day's numbers and the snapshot, so a repeated run never duplicates. */
  saveDay(day: string, rows: MerchantMetricRow[], snapshot: MerchantSnapshot): Promise<void>;
}

export type MerchantCollectResult = {
  pages: number;
  products: number;
  errors: number;
  stopped: 'quota' | 'auth' | 'error' | null;
};

export async function collectMerchant(a: {
  api: MerchantApi;
  store: MerchantStore;
  accessToken: string;
  merchantId: string;
  day: string;
}): Promise<MerchantCollectResult> {
  const all: MerchantProduct[] = [];
  const result: MerchantCollectResult = { pages: 0, products: 0, errors: 0, stopped: null };
  let token: string | null = null;
  try {
    do {
      const page = await a.api.listProducts({
        accessToken: a.accessToken,
        merchantId: a.merchantId,
        pageToken: token,
      });
      result.pages += 1;
      all.push(...parseMerchantProducts(page.raw));
      token = page.nextPageToken;
    } while (token && result.pages < MAX_PAGES);
  } catch (e) {
    // A half-read list would make the counts wrong: nothing is stored.
    result.stopped =
      e instanceof GoogleApiError && (e.code === 'quota' || e.code === 'auth') ? e.code : 'error';
    return result;
  }
  const summary = summarizeMerchant(all);
  const flagged = all
    .filter((p) => p.status !== 'approved' || p.issues.length > 0)
    .slice(0, SNAPSHOT_LIMIT);
  await a.store.saveDay(a.day, merchantMetricRows(summary), {
    day: a.day,
    summary,
    products: flagged,
  });
  result.products = summary.total;
  result.errors = summary.productErrors;
  return result;
}
