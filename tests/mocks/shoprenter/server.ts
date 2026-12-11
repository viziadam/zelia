// A small stand-in for the Shoprenter OAuth and REST API (SPEC 6.2). It speaks the same shapes the
// adapter relies on, enforces the 3 requests per second limit with real 429 answers, hands out
// expiring bearer tokens and answers XML unless `Accept: application/json` is sent, so the tests
// exercise token renewal, back-off and pacing without a live shop.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type MockProduct = {
  sku: string;
  stock1: number;
  price: number | string | null;
  [k: string]: unknown;
};
export type MockOrder = {
  id: string;
  innerId: string;
  body: Record<string, unknown>;
  status: string;
  trackingCode: string;
  shippingMethodName: string;
};
export type MockRequest = { method: string; path: string; at: number; status: number };

export type ShoprenterMockOptions = {
  shopName?: string;
  clientId?: string;
  clientSecret?: string;
  /** Seconds a token lives. */
  expiresIn?: number;
  rateLimitPerSec?: number;
};

export type ShoprenterMock =
  ReturnType<typeof startShoprenterMock> extends Promise<infer T> ? T : never;

export async function startShoprenterMock(opts: ShoprenterMockOptions = {}) {
  const shopName = opts.shopName ?? 'zelia-test';
  const clientId = opts.clientId ?? 'client-test';
  const clientSecret = opts.clientSecret ?? 'secret-test';
  const limit = opts.rateLimitPerSec ?? 3;
  const state = {
    products: [] as MockProduct[],
    orders: [] as MockOrder[],
    tokens: new Map<string, number>(),
    tokensIssued: 0,
    requests: [] as MockRequest[],
    rateLimited: 0,
    forced429: 0,
    forced429RetryAfter: '1',
    expiresIn: opts.expiresIn ?? 3600,
    failOrders: 0,
    window: [] as number[],
  };

  const send = (
    res: ServerResponse,
    status: number,
    body: unknown,
    headers: Record<string, string> = {},
  ) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
    res.end(JSON.stringify(body));
  };
  const readBody = (req: IncomingMessage) =>
    new Promise<string>((resolve) => {
      let b = '';
      req.on('data', (c) => (b += c));
      req.on('end', () => resolve(b));
    });

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://mock');
    const path = url.pathname;
    const log = (status: number) =>
      state.requests.push({
        method: req.method ?? 'GET',
        path: path + url.search,
        at: Date.now(),
        status,
      });
    const reply = (status: number, body: unknown, headers?: Record<string, string>) => {
      log(status);
      send(res, status, body, headers);
    };

    if (req.method === 'POST' && path === `/${shopName}/app/token`) {
      const form = new URLSearchParams(await readBody(req));
      if (
        form.get('grant_type') !== 'client_credentials' ||
        form.get('client_id') !== clientId ||
        form.get('client_secret') !== clientSecret
      )
        return reply(401, { error: 'invalid_client' });
      const token = `tok-${++state.tokensIssued}`;
      state.tokens.set(token, Date.now() + state.expiresIn * 1000);
      return reply(200, { access_token: token, token_type: 'Bearer', expires_in: state.expiresIn });
    }

    if (!path.startsWith('/api/')) return reply(404, { error: 'not_found' });

    // Rate limit: more than `limit` requests inside any second get a 429.
    const now = Date.now();
    state.window = state.window.filter((t) => now - t < 1000);
    if (state.forced429 > 0 || state.window.length >= limit) {
      if (state.forced429 > 0) state.forced429--;
      state.rateLimited++;
      return reply(429, { error: 'rate_limited' }, { 'retry-after': state.forced429RetryAfter });
    }
    state.window.push(now);

    const auth = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const expires = auth ? state.tokens.get(auth) : undefined;
    if (!expires || expires <= now) return reply(401, { error: 'invalid_token' });
    if (!String(req.headers.accept ?? '').includes('application/json')) {
      log(200);
      res.statusCode = 200;
      res.setHeader('content-type', 'application/xml');
      return void res.end('<response><note>send Accept: application/json</note></response>');
    }

    const rest = path.slice('/api/'.length);
    if (req.method === 'GET' && rest === 'products') {
      const lim = Math.min(Number(url.searchParams.get('limit') ?? 25) || 25, 200);
      const page = Math.max(Number(url.searchParams.get('page') ?? 0) || 0, 0);
      const items = state.products.slice(page * lim, page * lim + lim);
      return reply(200, { items, itemsPerPage: lim, page, total: state.products.length });
    }
    if (req.method === 'GET' && rest === 'orders') {
      const inner = url.searchParams.get('innerId');
      const items = state.orders
        .filter((o) => !inner || o.innerId === inner)
        .map((o) => orderJson(o));
      return reply(200, { items });
    }
    if (req.method === 'POST' && rest === 'orders') {
      if (state.failOrders > 0) {
        state.failOrders--;
        return reply(500, { error: 'boom' });
      }
      const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
      const order: MockOrder = {
        id: `ord-${state.orders.length + 1}`,
        innerId: String(body.innerId ?? ''),
        body,
        status: 'pending',
        trackingCode: '',
        shippingMethodName: '',
      };
      state.orders.push(order);
      return reply(201, orderJson(order));
    }
    const one = /^orders\/([^/]+)$/.exec(rest);
    if (req.method === 'GET' && one) {
      const o = state.orders.find((x) => x.id === one[1]);
      return o ? reply(200, orderJson(o)) : reply(404, { error: 'not_found' });
    }
    return reply(404, { error: 'not_found' });
  };

  const orderJson = (o: MockOrder) => ({
    id: o.id,
    href: `${base()}/api/orders/${o.id}`,
    innerId: o.innerId,
    orderStatus: { href: `${base()}/api/orderStatuses/${o.status}` },
    trackingCode: o.trackingCode,
    shippingMethodName: o.shippingMethodName,
  });

  const server: Server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  const base = () => `http://127.0.0.1:${port}`;

  return {
    shopName,
    clientId,
    clientSecret,
    baseUrl: base(),
    state,
    setProducts(products: MockProduct[]) {
      state.products = products;
    },
    /** Marks an order as shipped (or any status) the way an operator at the supplier would. */
    setOrder(
      id: string,
      patch: Partial<Pick<MockOrder, 'status' | 'trackingCode' | 'shippingMethodName'>>,
    ) {
      const o = state.orders.find((x) => x.id === id);
      if (!o) throw new Error(`no mock order ${id}`);
      Object.assign(o, patch);
    },
    /** Every token stops working at once (the shop revoked or expired them). */
    expireTokens() {
      for (const k of state.tokens.keys()) state.tokens.set(k, 0);
    },
    force429(count: number, retryAfter = '1') {
      state.forced429 = count;
      state.forced429RetryAfter = retryAfter;
    },
    close: () =>
      new Promise<void>((r) => {
        server.close(() => r());
        server.closeAllConnections();
      }),
  };
}
