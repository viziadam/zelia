import { timingSafeEqual } from 'node:crypto';
import {
  MAX_RETRIES,
  TokenBucket,
  listItems,
  parseShoprenterOrder,
  parseShoprenterProducts,
  parseShoprenterWebhook,
  buildShoprenterOrder,
  orderRef,
  ORDER_REF_FIELD,
  refId,
  retryDelayMs,
  shoprenterUrls,
  tokenLifetimeMs,
  tokenNeedsRenewal,
  type ShoprenterConfig,
  type ShoprenterProductRow,
} from '@/domain/shoprenter';
import type { SupplierAdapter } from './adapter';
import type { ShoprenterCredentials } from './secrets';

export const SHOPRENTER_TIMEOUT_MS = 20_000;
const PAGE_SIZE = 200;
const MAX_PAGES = 100;

/** A failure with a short, stable code (never a response body, a token or the client secret). */
export class ShoprenterError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'ShoprenterError';
  }
}

type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The limit is per app and shop, and adapters are created per call, so the pacing and the token
// live here, once per shop / client.
const buckets = new Map<string, TokenBucket>();
const tokens = new Map<string, { value: string; expiresAt: number; pending?: Promise<string> }>();

/** Forgets every cached token and pacing state (tests). */
export function resetShoprenterState(): void {
  buckets.clear();
  tokens.clear();
}

export type ShoprenterClientOptions = {
  config: ShoprenterConfig;
  creds: Pick<ShoprenterCredentials, 'clientId' | 'clientSecret'>;
  fetchImpl?: typeof fetch;
  sleep?: Sleep;
  now?: () => number;
};

export function createShoprenterClient(o: ShoprenterClientOptions) {
  const urls = shoprenterUrls(o.config);
  const f = o.fetchImpl ?? fetch;
  const sleep = o.sleep ?? realSleep;
  const now = o.now ?? Date.now;
  const tokenKey = `${o.config.shopName}:${o.creds.clientId}`;
  const bucket = () => {
    let b = buckets.get(o.config.shopName);
    if (!b) buckets.set(o.config.shopName, (b = new TokenBucket(undefined, undefined, now)));
    return b;
  };

  async function fetchToken(): Promise<string> {
    let res: Response;
    try {
      res = await f(urls.token, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: o.creds.clientId,
          client_secret: o.creds.clientSecret,
        }),
        redirect: 'manual',
        signal: AbortSignal.timeout(SHOPRENTER_TIMEOUT_MS),
      });
    } catch {
      throw new ShoprenterError('network');
    }
    if (res.status === 400 || res.status === 401 || res.status === 403)
      throw new ShoprenterError('auth_failed');
    if (!res.ok) throw new ShoprenterError(`http_${res.status}`);
    const json = (await res.json().catch(() => null)) as {
      access_token?: unknown;
      expires_in?: unknown;
    } | null;
    if (!json || typeof json.access_token !== 'string' || !json.access_token)
      throw new ShoprenterError('bad_token_response');
    tokens.set(tokenKey, {
      value: json.access_token,
      expiresAt: now() + tokenLifetimeMs(json.expires_in),
    });
    return json.access_token;
  }

  /** The cached token, renewed shortly before it expires; concurrent callers share one renewal. */
  async function token(force = false): Promise<string> {
    const cached = tokens.get(tokenKey);
    if (!force && cached && !tokenNeedsRenewal(cached.expiresAt, now())) return cached.value;
    if (cached?.pending) return cached.pending;
    const pending = fetchToken().finally(() => {
      const t = tokens.get(tokenKey);
      if (t) delete t.pending;
    });
    const entry = tokens.get(tokenKey) ?? { value: '', expiresAt: 0 };
    entry.pending = pending;
    tokens.set(tokenKey, entry);
    return pending;
  }

  async function request(
    method: 'GET' | 'POST',
    path: string,
    opts: { query?: Record<string, string | number>; body?: unknown } = {},
  ): Promise<unknown> {
    const url = new URL(path, urls.api);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, String(v));
    let renewed = false;
    for (let attempt = 0; ; attempt++) {
      const wait = bucket().reserve();
      if (wait > 0) await sleep(wait);
      const auth = await token();
      let res: Response;
      try {
        res = await f(url, {
          method,
          redirect: 'manual',
          signal: AbortSignal.timeout(SHOPRENTER_TIMEOUT_MS),
          headers: {
            Authorization: `Bearer ${auth}`,
            'Content-Type': 'application/json',
            // Without this the API answers XML.
            Accept: 'application/json',
          },
          ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
        });
      } catch {
        throw new ShoprenterError('network');
      }
      if (res.status === 401 && !renewed) {
        // A token the shop no longer accepts: get a new one once and repeat.
        renewed = true;
        await token(true);
        continue;
      }
      if (res.status === 429) {
        if (attempt >= MAX_RETRIES) throw new ShoprenterError('rate_limited');
        await sleep(retryDelayMs(attempt, res.headers.get('retry-after')));
        continue;
      }
      if (!res.ok)
        throw new ShoprenterError(res.status === 401 ? 'auth_failed' : `http_${res.status}`);
      if (!String(res.headers.get('content-type') ?? '').includes('json'))
        throw new ShoprenterError('not_json');
      return res.json();
    }
  }

  return { request, token };
}
export type ShoprenterClient = ReturnType<typeof createShoprenterClient>;

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export type ShoprenterSetup = {
  config: ShoprenterConfig;
  creds: ShoprenterCredentials | null;
};

export function createShoprenterAdapter(
  setup: ShoprenterSetup,
  deps: Pick<ShoprenterClientOptions, 'fetchImpl' | 'sleep' | 'now'> = {},
): SupplierAdapter {
  const { config, creds } = setup;
  const client = () => {
    if (!creds || !config.shopName) throw new ShoprenterError('not_configured');
    return createShoprenterClient({ config, creds, ...deps });
  };
  // One scan of the catalogue serves stock and price calls of the same adapter instance.
  let scan: Promise<ShoprenterProductRow[]> | null = null;
  const products = () =>
    (scan ??= (async () => {
      const c = client();
      const rows: ShoprenterProductRow[] = [];
      for (let page = 0; page < MAX_PAGES; page++) {
        const json = await c.request('GET', 'products', {
          query: { limit: PAGE_SIZE, page },
        });
        rows.push(...parseShoprenterProducts(json, config));
        if (listItems(json).length < PAGE_SIZE) break;
      }
      return rows;
    })());
  const wanted = (skus: string[]) => {
    const set = new Set(skus);
    return (r: ShoprenterProductRow) => set.has(r.sku);
  };

  return {
    id: 'shoprenter',
    async testConnection() {
      try {
        const c = client();
        await c.request('GET', 'products', { query: { limit: 1, page: 0 } });
        return { ok: true, detail: 'shoprenter: connected' };
      } catch (e) {
        return { ok: false, detail: e instanceof ShoprenterError ? e.code : 'error' };
      }
    },
    async fetchStock(skus) {
      const at = new Date();
      return (await products())
        .filter(wanted(skus))
        .map((r) => ({ sku: r.sku, quantity: r.quantity, updatedAt: at }));
    },
    async fetchPrices(skus) {
      return (await products())
        .filter((r) => r.price !== null && wanted(skus)(r))
        .map((r) => ({ sku: r.sku, priceHuf: r.price!, kind: config.priceKind }));
    },
    async forwardOrder(order) {
      const c = client();
      // Our order number is the key: an order the shop already has is not created twice.
      const existing = listItems(
        await c.request('GET', 'orders', {
          query: { [ORDER_REF_FIELD]: orderRef(order.orderNumber), limit: 1 },
        }),
      )[0];
      const found = existing ? refId(existing.id ?? existing.href) : '';
      if (found) return { externalId: found, status: 'sent' };
      const created = (await c.request('POST', 'orders', {
        body: buildShoprenterOrder(order),
      })) as Record<string, unknown> | null;
      const id = refId(created?.id ?? created?.href);
      if (!id) throw new ShoprenterError('no_order_id');
      return { externalId: id, status: 'sent' };
    },
    async fetchOrderStatus(externalId) {
      if (!/^[A-Za-z0-9_=+-]{1,200}$/.test(externalId)) throw new ShoprenterError('invalid_id');
      return parseShoprenterOrder(
        await client().request('GET', `orders/${encodeURIComponent(externalId)}`),
        config,
      );
    },
    async handleWebhook(req) {
      const key = new URL(req.url).searchParams.get('key') ?? '';
      if (!creds?.webhookSecret || !key || !safeEqual(key, creds.webhookSecret))
        throw new ShoprenterError('invalid_secret');
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return [];
      }
      return parseShoprenterWebhook(body);
    },
  };
}
