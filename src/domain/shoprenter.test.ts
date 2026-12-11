import { describe, expect, it } from 'vitest';
import {
  TokenBucket,
  buildShoprenterOrder,
  listItems,
  parseShoprenterOrder,
  parseShoprenterProducts,
  parseShoprenterWebhook,
  parseStatusList,
  readShoprenterConfig,
  refId,
  retryDelayMs,
  shoprenterUrls,
  tokenLifetimeMs,
  tokenNeedsRenewal,
  validateShoprenterConfig,
  type ShoprenterConfigInput,
} from './shoprenter';
import type { ForwardOrderPayload } from './supplier';

const input = (over: Partial<ShoprenterConfigInput> = {}): ShoprenterConfigInput => ({
  shopName: 'zellia',
  intervalMinutes: '30',
  priceKind: 'net',
  stockField: '',
  priceField: '',
  shippedStatuses: 'shipped, 7',
  cancelledStatuses: '',
  ...over,
});

describe('configuration', () => {
  it('accepts a normal setup, lower-cases the shop name and applies field defaults', () => {
    const r = validateShoprenterConfig(input({ shopName: ' Zellia-Bag ' }));
    expect(r).toMatchObject({
      ok: true,
      data: {
        shopName: 'zellia-bag',
        stockField: 'stock1',
        priceField: 'price',
        shippedStatuses: ['shipped', '7'],
        cancelledStatuses: [],
      },
    });
  });
  it('rejects a shop name that could change the address, bad intervals and bad fields', () => {
    for (const shopName of ['a/b', 'evil.com', '-x', 'x y', 'a@b', '']) {
      const r = validateShoprenterConfig(input({ shopName }));
      expect(r.ok).toBe(false);
    }
    expect(validateShoprenterConfig(input({ intervalMinutes: '5' }))).toMatchObject({
      errors: { intervalMinutes: 'out_of_range' },
    });
    expect(validateShoprenterConfig(input({ stockField: 'a b' }))).toMatchObject({
      errors: { stockField: 'invalid' },
    });
    expect(validateShoprenterConfig(input({ priceKind: 'x' }))).toMatchObject({
      errors: { priceKind: 'invalid' },
    });
    expect(validateShoprenterConfig(input({ shippedStatuses: 'ok, <b>' }))).toMatchObject({
      errors: { shippedStatuses: 'invalid' },
    });
  });
  it('keeps the test base address and reads stored settings with defaults', () => {
    const r = validateShoprenterConfig(input(), { testBaseUrl: 'http://127.0.0.1:1' });
    expect(r.ok && r.data.testBaseUrl).toBe('http://127.0.0.1:1');
    expect(readShoprenterConfig(null)).toMatchObject({ intervalMinutes: 30, stockField: 'stock1' });
    expect(readShoprenterConfig({ shopName: 'x', intervalMinutes: 5 }).intervalMinutes).toBe(30);
  });
  it('parses status lists', () => {
    expect(parseStatusList(' a, b ,, a ')).toEqual(['a', 'b']);
    expect(parseStatusList('')).toEqual([]);
    expect(parseStatusList('x'.repeat(61))).toBeNull();
  });
  it('builds the addresses from the shop name', () => {
    expect(shoprenterUrls({ shopName: 'zellia', testBaseUrl: '' })).toEqual({
      token: 'https://oauth.app.shoprenter.net/zellia/app/token',
      api: 'https://zellia.api2.myshoprenter.hu/api/',
    });
    expect(shoprenterUrls({ shopName: 'zellia', testBaseUrl: 'http://127.0.0.1:9/' })).toEqual({
      token: 'http://127.0.0.1:9/zellia/app/token',
      api: 'http://127.0.0.1:9/api/',
    });
  });
});

describe('request pacing', () => {
  it('spaces requests slightly more than a third of a second apart', () => {
    let t = 1000;
    const b = new TokenBucket(3, 1, () => t);
    expect(b.reserve()).toBe(0);
    expect(b.reserve()).toBe(351);
    expect(b.reserve()).toBe(702);
    t += 2000;
    expect(b.reserve()).toBe(0);
  });
  it('never exceeds 3 requests in any one-second window', () => {
    let t = 0;
    const b = new TokenBucket(3, 1, () => t);
    const sent: number[] = [];
    for (let i = 0; i < 30; i++) {
      const wait = b.reserve();
      sent.push(t + wait);
      t += 10;
    }
    for (const s of sent)
      expect(sent.filter((x) => x >= s && x < s + 1000).length).toBeLessThanOrEqual(3);
  });
  it('backs off exponentially, follows Retry-After and caps the wait', () => {
    expect([0, 1, 2, 3, 4, 5].map((a) => retryDelayMs(a, null))).toEqual([
      500, 1000, 2000, 4000, 8000, 8000,
    ]);
    expect(retryDelayMs(0, '2')).toBe(2000);
    expect(retryDelayMs(0, '9999')).toBe(30_000);
    expect(retryDelayMs(1, 'soon')).toBe(1000);
  });
  it('renews a token two minutes before it expires', () => {
    expect(tokenNeedsRenewal(10_000_000, 9_000_000)).toBe(false);
    expect(tokenNeedsRenewal(10_000_000, 9_890_000)).toBe(true);
    expect(tokenLifetimeMs(3600)).toBe(3_600_000);
    expect(tokenLifetimeMs(undefined)).toBe(3_600_000);
  });
});

describe('mapping', () => {
  it('reads references and list pages', () => {
    expect(refId('https://s.api2.myshoprenter.hu/api/orderStatuses/7')).toBe('7');
    expect(refId({ href: 'x/orders/b3JkZXItMQ==' })).toBe('b3JkZXItMQ==');
    expect(refId(12)).toBe('12');
    expect(refId(null)).toBe('');
    expect(listItems({ items: [{ a: 1 }, 3, null] })).toEqual([{ a: 1 }]);
    expect(listItems('x')).toEqual([]);
  });
  it('reads products with the configured stock and price fields', () => {
    const json = {
      items: [
        { sku: ' A-1 ', stock1: '12', price: '1000.0000' },
        { sku: 'B-2', stock1: -3, price: null },
        { sku: 'C-3', stock1: 'x' },
        { stock1: 5 },
        { sku: 'D-4', stock2: 9, price: 5 },
      ],
    };
    expect(parseShoprenterProducts(json, { stockField: 'stock1', priceField: 'price' })).toEqual([
      { sku: 'A-1', quantity: 12, price: 1000 },
      { sku: 'B-2', quantity: 0, price: null },
    ]);
    expect(parseShoprenterProducts(json, { stockField: 'stock2', priceField: 'price' })).toEqual([
      { sku: 'D-4', quantity: 9, price: 5 },
    ]);
  });
  const order: ForwardOrderPayload = {
    orderNumber: 1042,
    recipient: {
      name: 'Ana Maria Popa',
      phone: '+40721000111',
      email: 'ana@example.ro',
      county: 'Cluj',
      city: 'Cluj-Napoca',
      street: 'Strada Test 1',
      details: 'ap. 4',
      postalCode: '400114',
    },
    items: [
      { sku: 'ZB-1', supplierSku: 'SUP-1', name: 'Troler', variantLabel: 'Albastru', quantity: 2 },
      { sku: 'ZB-2', supplierSku: '', name: 'Rucsac', variantLabel: '', quantity: 1 },
    ],
    codAmountBani: 24990,
    currency: 'RON',
    note: 'Fragile',
  };
  it('builds the order body with our order number as the reference', () => {
    const b = buildShoprenterOrder(order) as Record<string, unknown>;
    expect(b.innerId).toBe('ZELIA-1042');
    expect(b.firstname).toBe('Ana');
    expect(b.lastname).toBe('Maria Popa');
    expect(b.shippingAddress1).toBe('Strada Test 1, ap. 4');
    expect(b.shippingCountryName).toBe('Romania');
    expect(b.comment).toBe('Zelia #1042 | COD: 249.90 RON | Fragile');
    expect(b.orderProducts).toEqual([
      { sku: 'SUP-1', name: 'Troler (Albastru)', quantity: 2 },
      { sku: 'ZB-2', name: 'Rucsac', quantity: 1 },
    ]);
  });
  it('leaves the COD note out of a paid order', () => {
    const b = buildShoprenterOrder({ ...order, codAmountBani: null, note: '' }) as {
      comment: string;
    };
    expect(b.comment).toBe('Zelia #1042');
  });
  const cfg = { shippedStatuses: ['shipped', '7'], cancelledStatuses: ['9'] };
  it('treats a shipped status as shipped only with a tracking number', () => {
    expect(
      parseShoprenterOrder(
        { orderStatus: { href: 'x/orderStatuses/7' }, trackingCode: ' AWB1 ' },
        cfg,
      ),
    ).toMatchObject({ kind: 'shipped', status: '7', trackingNumber: 'AWB1' });
    expect(parseShoprenterOrder({ orderStatus: 'x/orderStatuses/7' }, cfg).kind).toBe('pending');
    expect(
      parseShoprenterOrder({ orderStatus: '1', orderStatusName: 'Shipped', trackingCode: 'T' }, cfg)
        .kind,
    ).toBe('shipped');
    expect(parseShoprenterOrder({ orderStatus: 'x/9', trackingCode: 'T' }, cfg).kind).toBe(
      'cancelled',
    );
    expect(parseShoprenterOrder(null, cfg).kind).toBe('pending');
  });
  it('reads only the event name and the order id of a webhook', () => {
    expect(
      parseShoprenterWebhook({ event: 'order_status_change', order: { id: 'abc', secret: 'x' } }),
    ).toEqual([{ kind: 'order_status_change', externalId: 'abc' }]);
    expect(
      parseShoprenterWebhook([
        { type: 'order_confirm', data: { href: 'https://s/api/orders/b3Jk' } },
        { type: 'product_update', order: { id: '1' } },
        { event: 'order_confirm' },
      ]),
    ).toEqual([{ kind: 'order_confirm', externalId: 'b3Jk' }]);
    expect(parseShoprenterWebhook('nope')).toEqual([]);
  });
});
