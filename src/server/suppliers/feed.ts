import {
  checkFeedUrl,
  parseSupplierFeed,
  type FeedConfig,
  type FeedParseResult,
} from '@/domain/supplier-feed';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import type { SupplierAdapter } from './adapter';

/** What the feed needs to be fetched. The address may carry a secret token, so it is stored encrypted. */
export type FeedCredentials = { url: string; headerName: string; headerValue: string };

export const FEED_TIMEOUT_MS = 20_000;
export const FEED_MAX_BYTES = 15 * 1024 * 1024;
const MAX_REDIRECTS = 3;

/** Production never fetches from the server's own network; development and tests may (a local test feed). */
export const allowPrivateFeedHosts = (): boolean => process.env.NODE_ENV !== 'production';

export const sealFeedCredentials = (c: FeedCredentials): string => encryptSecret(JSON.stringify(c));

export function openFeedCredentials(sealed: string | null | undefined): FeedCredentials | null {
  if (!sealed) return null;
  try {
    const c = JSON.parse(decryptSecret(sealed)) as Partial<FeedCredentials>;
    return typeof c.url === 'string' && c.url
      ? { url: c.url, headerName: c.headerName ?? '', headerValue: c.headerValue ?? '' }
      : null;
  } catch {
    return null;
  }
}

/** Only the host is ever shown or logged: the rest of the address may hold a token. */
export const feedHost = (url: string): string => {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
};

export type FeedFetchResult =
  | { ok: true; text: string }
  | {
      ok: false;
      code: 'invalid_url' | 'private_host' | 'http_error' | 'too_large' | 'timeout' | 'network';
      status?: number;
    };

/**
 * Downloads the feed with a time limit and a size limit. Redirects are followed by hand so each hop
 * is checked again (a public address must not bounce us to an internal one).
 */
export async function fetchFeedText(
  creds: FeedCredentials,
  fetchImpl: typeof fetch = fetch,
): Promise<FeedFetchResult> {
  let url = creds.url;
  const originHost = feedHost(creds.url);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const check = checkFeedUrl(url, { allowPrivate: allowPrivateFeedHosts() });
    if (!check.ok)
      return { ok: false, code: check.code === 'private_host' ? 'private_host' : 'invalid_url' };
    let res: Response;
    try {
      res = await fetchImpl(check.url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
        headers: {
          Accept: 'text/csv, application/xml, text/xml, text/plain, */*',
          // The header is a secret for this host only; a redirect to another host does not get it.
          ...(creds.headerName && creds.headerValue && check.url.host === originHost
            ? { [creds.headerName]: creds.headerValue }
            : {}),
        },
      });
    } catch (e) {
      return {
        ok: false,
        code: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'network',
      };
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, check.url).toString();
      continue;
    }
    if (!res.ok) return { ok: false, code: 'http_error', status: res.status };
    const declared = Number(res.headers.get('content-length') ?? 0);
    if (declared > FEED_MAX_BYTES) return { ok: false, code: 'too_large' };
    const reader = res.body?.getReader();
    if (!reader) return { ok: true, text: await res.text() };
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > FEED_MAX_BYTES) {
        await reader.cancel();
        return { ok: false, code: 'too_large' };
      }
      chunks.push(value);
    }
    return { ok: true, text: new TextDecoder('utf-8').decode(Buffer.concat(chunks)) };
  }
  return { ok: false, code: 'network' };
}

export type FeedLoad =
  { ok: true; parsed: Extract<FeedParseResult, { ok: true }> } | { ok: false; code: string };

/** Fetch and read in one step: the error is a short code, never the address or a response body. */
export async function loadFeed(
  creds: FeedCredentials,
  cfg: FeedConfig,
  fetchImpl?: typeof fetch,
): Promise<FeedLoad> {
  const got = await fetchFeedText(creds, fetchImpl);
  if (!got.ok) return { ok: false, code: got.status ? `http_${got.status}` : got.code };
  const parsed = parseSupplierFeed(got.text, cfg);
  return parsed.ok ? { ok: true, parsed } : { ok: false, code: parsed.code };
}

/**
 * Stock and prices come from the feed; a feed cannot take orders, so forwarding prepares the order
 * sheet exactly like the manual mode (the operator passes it on).
 */
export function createFeedAdapter(
  setup: { creds: FeedCredentials | null; config: FeedConfig },
  fetchImpl?: typeof fetch,
): SupplierAdapter {
  const load = async () => {
    if (!setup.creds) return { ok: false as const, code: 'no_feed_url' };
    return loadFeed(setup.creds, setup.config, fetchImpl);
  };
  return {
    id: 'feed',
    async testConnection() {
      const r = await load();
      return r.ok
        ? { ok: true, detail: `feed: ${r.parsed.rows.length} rows` }
        : { ok: false, detail: r.code };
    },
    async fetchStock(skus) {
      const r = await load();
      if (!r.ok) throw new Error(r.code);
      const wanted = new Set(skus);
      const now = new Date();
      return r.parsed.rows
        .filter((x) => wanted.has(x.sku))
        .map((x) => ({ sku: x.sku, quantity: x.quantity, updatedAt: now }));
    },
    async fetchPrices(skus) {
      const r = await load();
      if (!r.ok) throw new Error(r.code);
      const wanted = new Set(skus);
      return r.parsed.rows
        .filter((x) => x.priceHuf !== null && wanted.has(x.sku))
        .map((x) => ({ sku: x.sku, priceHuf: x.priceHuf!, kind: setup.config.priceKind }));
    },
    async forwardOrder(order) {
      return { externalId: String(order.orderNumber), status: 'sheet' };
    },
  };
}
