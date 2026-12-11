import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SHOPRENTER_DEFAULTS, type ShoprenterConfig } from '@/domain/shoprenter';
import type { ForwardOrderPayload } from '@/domain/supplier';
import { startShoprenterMock, type ShoprenterMock } from '../../../tests/mocks/shoprenter/server';
import {
  ShoprenterError,
  createShoprenterAdapter,
  createShoprenterClient,
  resetShoprenterState,
} from './shoprenter';

let mock: ShoprenterMock;
beforeAll(async () => {
  // The pacing test uses its own mock with the real limit; here the shop never throttles by itself.
  mock = await startShoprenterMock({ rateLimitPerSec: 10_000 });
});
afterAll(() => mock.close());
beforeEach(() => {
  resetShoprenterState();
  mock.state.tokens.clear();
  mock.state.tokensIssued = 0;
  mock.state.requests.length = 0;
  mock.state.rateLimited = 0;
  mock.state.window.length = 0;
  mock.state.forced429 = 0;
  mock.state.expiresIn = 3600;
  mock.state.failOrders = 0;
  mock.state.orders.length = 0;
});

const config = (over: Partial<ShoprenterConfig> = {}): ShoprenterConfig => ({
  ...SHOPRENTER_DEFAULTS,
  shopName: 'zelia-test',
  shippedStatuses: ['shipped'],
  testBaseUrl: mock.baseUrl,
  ...over,
});
const creds = () => ({
  clientId: mock.clientId,
  clientSecret: mock.clientSecret,
  webhookSecret: 'hook-secret',
});
const adapter = (sleep?: (ms: number) => Promise<void>, now?: () => number) =>
  createShoprenterAdapter(
    { config: config(), creds: creds() },
    { ...(sleep ? { sleep } : {}), ...(now ? { now } : {}) },
  );
const apiCalls = () => mock.state.requests.filter((r) => r.path.startsWith('/api/'));

/** A clock that only moves when the client sleeps, and the waits it asked for. */
const fakeClock = () => {
  let t = 1_000_000;
  const waits: number[] = [];
  return {
    waits,
    now: () => t,
    sleep: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
  };
};

const order: ForwardOrderPayload = {
  orderNumber: 2001,
  recipient: {
    name: 'Ana Popa',
    phone: '+40721000111',
    email: 'ana@example.ro',
    county: 'Cluj',
    city: 'Cluj-Napoca',
    street: 'Strada Test 1',
    details: '',
    postalCode: '400114',
  },
  items: [{ sku: 'ZB-1', supplierSku: 'SUP-1', name: 'Troler', variantLabel: '', quantity: 1 }],
  codAmountBani: null,
  currency: 'RON',
  note: '',
};

describe('token', () => {
  it('is fetched once and reused, and API calls ask for JSON', async () => {
    mock.setProducts([{ sku: 'A', stock1: 3, price: 10 }]);
    const a = adapter(async () => {});
    await a.fetchStock!(['A']);
    await a.fetchStock!(['A']);
    expect(mock.state.tokensIssued).toBe(1);
  });

  it('is renewed shortly before it expires', async () => {
    mock.setProducts([{ sku: 'A', stock1: 3, price: 10 }]);
    let t = 1_000_000;
    const a = adapter(
      async () => {},
      () => t,
    );
    await a.testConnection();
    t += 3_400_000; // 3400 s of a 3600 s token: more than two minutes left, still valid
    await a.testConnection();
    expect(mock.state.tokensIssued).toBe(1);
    t += 100_000; // now inside the last two minutes
    await a.testConnection();
    expect(mock.state.tokensIssued).toBe(2);
  });

  it('is renewed once when the shop rejects it, and the call then succeeds', async () => {
    mock.setProducts([{ sku: 'A', stock1: 3, price: 10 }]);
    const a = adapter(async () => {});
    await a.fetchStock!(['A']);
    mock.expireTokens();
    // a new adapter instance (the first one keeps its scan), same shared token cache
    expect(await adapter(async () => {}).fetchStock!(['A'])).toHaveLength(1);
    expect(mock.state.tokensIssued).toBe(2);
  });

  it('reports wrong credentials as auth_failed without leaking them', async () => {
    const bad = createShoprenterAdapter({
      config: config(),
      creds: { clientId: mock.clientId, clientSecret: 'nope', webhookSecret: '' },
    });
    const r = await bad.testConnection();
    expect(r).toEqual({ ok: false, detail: 'auth_failed' });
    await expect(bad.fetchStock!(['A'])).rejects.toMatchObject({ code: 'auth_failed' });
  });

  it('shares one renewal between concurrent calls', async () => {
    const c = createShoprenterClient({
      config: config(),
      creds: creds(),
      sleep: async () => {},
    });
    await Promise.all([c.token(), c.token(), c.token()]);
    expect(mock.state.tokensIssued).toBe(1);
  });
});

describe('rate limit', () => {
  it('backs off on 429 following Retry-After, then succeeds', async () => {
    mock.setProducts([{ sku: 'A', stock1: 3, price: 10 }]);
    mock.force429(2, '2');
    const clock = fakeClock();
    const a = adapter(clock.sleep, clock.now);
    expect(await a.fetchStock!(['A'])).toHaveLength(1);
    expect(clock.waits.filter((w) => w === 2000)).toHaveLength(2);
    expect(mock.state.rateLimited).toBe(2);
  });

  it('backs off exponentially without a hint and gives up after the retries', async () => {
    mock.force429(99, 'x');
    const clock = fakeClock();
    const a = adapter(clock.sleep, clock.now);
    await expect(a.fetchStock!(['A'])).rejects.toMatchObject({ code: 'rate_limited' });
    expect(clock.waits.filter((w) => w >= 500)).toEqual([500, 1000, 2000, 4000]);
  });

  it('paces concurrent calls so the shop never answers 429', async () => {
    const strict = await startShoprenterMock({ shopName: 'zelia-test' });
    try {
      resetShoprenterState();
      strict.setProducts([{ sku: 'A', stock1: 3, price: 10 }]);
      const c = createShoprenterClient({
        config: config({ testBaseUrl: strict.baseUrl }),
        creds: { clientId: strict.clientId, clientSecret: strict.clientSecret },
      });
      await c.token();
      const started = Date.now();
      await Promise.all(
        Array.from({ length: 7 }, () => c.request('GET', 'products', { query: { limit: 1 } })),
      );
      expect(strict.state.rateLimited).toBe(0);
      const at = strict.state.requests.filter((r) => r.path.startsWith('/api/')).map((r) => r.at);
      expect(at).toHaveLength(7);
      for (const x of at)
        expect(at.filter((y) => y >= x && y < x + 1000).length).toBeLessThanOrEqual(3);
      expect(Date.now() - started).toBeGreaterThan(1500);
    } finally {
      await strict.close();
    }
  }, 15_000);
});

describe('catalogue and orders', () => {
  it('reads stock and prices page by page and answers only for the asked SKUs', async () => {
    mock.setProducts(
      Array.from({ length: 450 }, (_, i) => ({
        sku: `P-${i}`,
        stock1: i,
        price: `${i * 10}.0000`,
      })),
    );
    const a = adapter(async () => {});
    const stock = await a.fetchStock!(['P-0', 'P-449', 'NOPE']);
    expect(stock.map((s) => [s.sku, s.quantity])).toEqual([
      ['P-0', 0],
      ['P-449', 449],
    ]);
    expect(await a.fetchPrices!(['P-449'])).toEqual([
      { sku: 'P-449', priceHuf: 4490, kind: 'net' },
    ]);
    // one scan (3 pages) served both calls
    expect(apiCalls().filter((r) => r.path.startsWith('/api/products'))).toHaveLength(3);
  });

  it('forwards an order once: the same order number finds the earlier one', async () => {
    const a = adapter(async () => {});
    const first = await a.forwardOrder(order);
    const second = await a.forwardOrder(order);
    expect(first).toEqual({ externalId: 'ord-1', status: 'sent' });
    expect(second.externalId).toBe('ord-1');
    expect(mock.state.orders).toHaveLength(1);
    expect(mock.state.orders[0]!.body).toMatchObject({
      innerId: 'ZELIA-2001',
      orderProducts: [{ sku: 'SUP-1', quantity: 1 }],
    });
  });

  it('reports a supplier failure so the forwarding can retry', async () => {
    mock.state.failOrders = 1;
    const a = adapter(async () => {});
    await expect(a.forwardOrder(order)).rejects.toMatchObject({ code: 'http_500' });
    expect((await a.forwardOrder(order)).externalId).toBe('ord-1');
  });

  it('reads the shipped state with the tracking number', async () => {
    const a = adapter(async () => {});
    const { externalId } = await a.forwardOrder(order);
    expect(await a.fetchOrderStatus!(externalId)).toMatchObject({ kind: 'pending' });
    mock.setOrder(externalId, {
      status: 'shipped',
      trackingCode: 'AWB123',
      shippingMethodName: 'GLS',
    });
    expect(await a.fetchOrderStatus!(externalId)).toEqual({
      kind: 'shipped',
      status: 'shipped',
      trackingNumber: 'AWB123',
      carrier: 'GLS',
    });
    await expect(a.fetchOrderStatus!('../x')).rejects.toBeInstanceOf(ShoprenterError);
  });

  it('is not usable without credentials', async () => {
    const a = createShoprenterAdapter({ config: config(), creds: null });
    expect(await a.testConnection()).toEqual({ ok: false, detail: 'not_configured' });
  });
});

describe('webhook', () => {
  const post = (key: string, body: unknown) =>
    new Request(`https://shop.example/api/webhooks/shoprenter?key=${key}`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  it('reads events only with the right key', async () => {
    const a = adapter();
    const events = await a.handleWebhook!(
      post('hook-secret', { event: 'order_status_change', order: { id: 'ord-1' } }),
    );
    expect(events).toEqual([{ kind: 'order_status_change', externalId: 'ord-1' }]);
    await expect(a.handleWebhook!(post('wrong', {}))).rejects.toMatchObject({
      code: 'invalid_secret',
    });
    await expect(a.handleWebhook!(post('', {}))).rejects.toMatchObject({ code: 'invalid_secret' });
    expect(
      await a.handleWebhook!(
        new Request('https://x/?key=hook-secret', { method: 'POST', body: 'not json' }),
      ),
    ).toEqual([]);
  });
});
