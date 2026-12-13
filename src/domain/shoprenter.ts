// Shoprenter API adapter, domain part (SPEC 6.2/6.3): configuration, request pacing, and the
// mapping between our shapes and the Shoprenter resources. No I/O here; the HTTP client lives in
// `src/server/suppliers/shoprenter.ts`.
//
// The exact Shoprenter field names are mapped from https://doc.shoprenter.hu without access to a
// live shop; every field that is not certain is marked TODO(verify-shoprenter-field) and the ones
// that matter most can be overridden in the configuration.
import type { ForwardOrderPayload } from './supplier';
import { MIN_INTERVAL_MINUTES, MAX_INTERVAL_MINUTES, type PriceKind } from './supplier-feed';

// ───────────── Configuration ─────────────

export type ShoprenterConfig = {
  shopName: string;
  /** How often stock and prices are polled (there is no webhook for them). */
  intervalMinutes: number;
  /** Whether the product `price` the shop returns is net or gross. TODO(verify-shoprenter-field) */
  priceKind: PriceKind;
  /** Product field with the stock (Shoprenter has stock1..stock4). TODO(verify-shoprenter-field) */
  stockField: string;
  /** Product field with the price. TODO(verify-shoprenter-field) */
  priceField: string;
  /** Order status ids or names (as the shop returns them) that mean "shipped". */
  shippedStatuses: string[];
  /** Order status ids or names that mean "cancelled". */
  cancelledStatuses: string[];
  /** Replaces both base addresses; honoured outside production only (the mock server). */
  testBaseUrl: string;
};

export const SHOPRENTER_DEFAULTS: ShoprenterConfig = {
  shopName: '',
  intervalMinutes: 30,
  priceKind: 'net',
  stockField: 'stock1',
  priceField: 'price',
  shippedStatuses: [],
  cancelledStatuses: [],
  testBaseUrl: '',
};

const SHOP_NAME = /^[a-z0-9][a-z0-9-]{0,58}$/;
const FIELD = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const STATUS_ITEM = /^[\p{L}\p{N} _.-]{1,60}$/u;

export type ShoprenterConfigInput = {
  shopName: string;
  intervalMinutes: string;
  priceKind: string;
  stockField: string;
  priceField: string;
  /** Comma separated. */
  shippedStatuses: string;
  cancelledStatuses: string;
};
export type ShoprenterConfigErrors = Partial<
  Record<
    | 'shopName'
    | 'intervalMinutes'
    | 'priceKind'
    | 'stockField'
    | 'priceField'
    | 'shippedStatuses'
    | 'cancelledStatuses',
    'invalid' | 'required' | 'out_of_range'
  >
>;

/** Splits "shipped, 12 ,," into clean items; null when one of them is not a plain label. */
export function parseStatusList(raw: string): string[] | null {
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (items.length > 20 || items.some((s) => !STATUS_ITEM.test(s))) return null;
  return [...new Set(items)];
}

export function validateShoprenterConfig(
  i: ShoprenterConfigInput,
  keep: { testBaseUrl?: string } = {},
): { ok: true; data: ShoprenterConfig } | { ok: false; errors: ShoprenterConfigErrors } {
  const errors: ShoprenterConfigErrors = {};
  const shopName = i.shopName.trim().toLowerCase();
  if (!shopName) errors.shopName = 'required';
  else if (!SHOP_NAME.test(shopName)) errors.shopName = 'invalid';
  const minutes = /^\d{1,6}$/.test(i.intervalMinutes.trim()) ? Number(i.intervalMinutes) : NaN;
  if (Number.isNaN(minutes)) errors.intervalMinutes = 'invalid';
  else if (minutes < MIN_INTERVAL_MINUTES || minutes > MAX_INTERVAL_MINUTES)
    errors.intervalMinutes = 'out_of_range';
  const priceKind = i.priceKind === 'gross' ? 'gross' : i.priceKind === 'net' ? 'net' : null;
  if (!priceKind) errors.priceKind = 'invalid';
  const stockField = i.stockField.trim() || SHOPRENTER_DEFAULTS.stockField;
  if (!FIELD.test(stockField)) errors.stockField = 'invalid';
  const priceField = i.priceField.trim() || SHOPRENTER_DEFAULTS.priceField;
  if (!FIELD.test(priceField)) errors.priceField = 'invalid';
  const shipped = parseStatusList(i.shippedStatuses);
  if (!shipped) errors.shippedStatuses = 'invalid';
  const cancelled = parseStatusList(i.cancelledStatuses);
  if (!cancelled) errors.cancelledStatuses = 'invalid';
  if (Object.keys(errors).length || !priceKind || !shipped || !cancelled)
    return { ok: false, errors };
  return {
    ok: true,
    data: {
      shopName,
      intervalMinutes: minutes,
      priceKind,
      stockField,
      priceField,
      shippedStatuses: shipped,
      cancelledStatuses: cancelled,
      testBaseUrl: keep.testBaseUrl ?? '',
    },
  };
}

export function readShoprenterConfig(raw: unknown): ShoprenterConfig {
  const c = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown, d: string) => (typeof v === 'string' && v ? v : d);
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const minutes = Number(c.intervalMinutes);
  return {
    shopName: str(c.shopName, ''),
    intervalMinutes:
      Number.isInteger(minutes) && minutes >= MIN_INTERVAL_MINUTES
        ? minutes
        : SHOPRENTER_DEFAULTS.intervalMinutes,
    priceKind: c.priceKind === 'gross' ? 'gross' : 'net',
    stockField: str(c.stockField, SHOPRENTER_DEFAULTS.stockField),
    priceField: str(c.priceField, SHOPRENTER_DEFAULTS.priceField),
    shippedStatuses: list(c.shippedStatuses),
    cancelledStatuses: list(c.cancelledStatuses),
    testBaseUrl: str(c.testBaseUrl, ''),
  };
}

/** Token and API base addresses (SPEC 6.2); `testBaseUrl` points both at the mock server. */
export function shoprenterUrls(cfg: Pick<ShoprenterConfig, 'shopName' | 'testBaseUrl'>): {
  token: string;
  api: string;
} {
  if (cfg.testBaseUrl) {
    const base = cfg.testBaseUrl.replace(/\/+$/, '');
    return { token: `${base}/${cfg.shopName}/app/token`, api: `${base}/api/` };
  }
  return {
    token: `https://oauth.app.shoprenter.net/${cfg.shopName}/app/token`,
    api: `https://${cfg.shopName}.api2.myshoprenter.hu/api/`,
  };
}

// ───────────── Pacing: 3 requests / second / shop ─────────────

export const SHOPRENTER_RATE_PER_SEC = 3;
/** Paced a little under the limit so timer jitter never puts a fourth request in one second. */
const SAFETY = 0.95;

/**
 * Client-side token bucket. `reserve()` claims the next slot and says how many milliseconds to wait
 * before using it, so concurrent callers queue up instead of racing past the limit.
 */
export class TokenBucket {
  private readonly rate: number;
  private tokens: number;
  private last: number;
  constructor(
    ratePerSec = SHOPRENTER_RATE_PER_SEC,
    // One slot of burst: requests are spaced evenly, so no sliding second ever holds more than the limit.
    private readonly burst = 1,
    private readonly now: () => number = Date.now,
  ) {
    this.rate = ratePerSec * SAFETY;
    this.tokens = burst;
    this.last = now();
  }
  reserve(): number {
    const t = this.now();
    this.tokens = Math.min(this.burst, this.tokens + ((t - this.last) / 1000) * this.rate);
    this.last = t;
    this.tokens -= 1;
    return this.tokens >= 0 ? 0 : Math.ceil((-this.tokens / this.rate) * 1000);
  }
}

export const MAX_RETRIES = 4;
const MAX_WAIT_MS = 30_000;

/** Waiting time before retry number `attempt` (0-based) of a 429: the server's hint or exponential. */
export function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const secs = retryAfter && /^\d{1,4}$/.test(retryAfter.trim()) ? Number(retryAfter) : null;
  if (secs !== null) return Math.min(secs * 1000, MAX_WAIT_MS);
  return Math.min(500 * 2 ** attempt, 8000);
}

/** True when a token expires within `skewMs` (it is renewed before it can fail a request). */
export const tokenNeedsRenewal = (expiresAt: number, now: number, skewMs = 120_000): boolean =>
  now >= expiresAt - skewMs;

/** Token lifetime in ms from the token response; about an hour when the shop does not say. */
export function tokenLifetimeMs(expiresIn: unknown): number {
  const s = Number(expiresIn);
  return Number.isFinite(s) && s > 0 ? s * 1000 : 3600_000;
}

// ───────────── Mapping: Shoprenter resources ─────────────

/** The last path segment of a Shoprenter reference ("…/orderStatuses/7" → "7") or a plain id. */
export function refId(v: unknown): string {
  if (typeof v === 'string' || typeof v === 'number')
    return String(v).split('/').filter(Boolean).pop() ?? '';
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if (typeof o.href === 'string') return refId(o.href);
    if (o.id !== undefined) return refId(o.id);
  }
  return '';
}

/** Items of a Shoprenter list response (`items`); anything else is an empty page. */
export function listItems(json: unknown): Record<string, unknown>[] {
  const items = (json as { items?: unknown } | null)?.items;
  return Array.isArray(items)
    ? items.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    : [];
}

export type ShoprenterProductRow = { sku: string; quantity: number; price: number | null };

const wholeNumber = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/** Products of one page as (SKU, stock, price); rows without a SKU or a stock figure are skipped. */
export function parseShoprenterProducts(
  json: unknown,
  cfg: Pick<ShoprenterConfig, 'stockField' | 'priceField'>,
): ShoprenterProductRow[] {
  const rows: ShoprenterProductRow[] = [];
  for (const p of listItems(json)) {
    const sku = typeof p.sku === 'string' ? p.sku.trim() : '';
    const qty = wholeNumber(p[cfg.stockField]);
    if (!sku || qty === null) continue;
    const price = wholeNumber(p[cfg.priceField]);
    rows.push({
      sku,
      quantity: Math.max(0, Math.floor(qty)),
      price: price === null ? null : Math.round(price),
    });
  }
  return rows;
}

/** The body of `POST /orders`. TODO(verify-shoprenter-field): the whole order resource shape. */
export const ORDER_REF_FIELD = 'innerId';
export const orderRef = (orderNumber: number) => `ZELIA-${orderNumber}`;

export function buildShoprenterOrder(o: ForwardOrderPayload): Record<string, unknown> {
  const [firstname, ...rest] = o.recipient.name.split(' ');
  const lastname = rest.join(' ');
  const street = [o.recipient.street, o.recipient.details].filter(Boolean).join(', ');
  const comment = [
    `Zelia #${o.orderNumber}`,
    o.codAmountBani !== null ? `COD: ${(o.codAmountBani / 100).toFixed(2)} RON` : null,
    o.note || null,
  ]
    .filter(Boolean)
    .join(' | ');
  return {
    [ORDER_REF_FIELD]: orderRef(o.orderNumber),
    firstname: firstname ?? '',
    lastname,
    email: o.recipient.email,
    phone: o.recipient.phone,
    shippingFirstname: firstname ?? '',
    shippingLastname: lastname,
    shippingAddress1: street,
    shippingCity: o.recipient.city,
    shippingPostcode: o.recipient.postalCode,
    shippingZoneName: o.recipient.county,
    shippingCountryName: 'Romania',
    comment,
    orderProducts: o.items.map((i) => ({
      sku: i.supplierSku || i.sku,
      name: i.variantLabel ? `${i.name} (${i.variantLabel})` : i.name,
      quantity: i.quantity,
    })),
  };
}

export type SupplierOrderState = {
  kind: 'pending' | 'shipped' | 'cancelled';
  /** The raw status id or name as the shop reports it. */
  status: string;
  trackingNumber: string;
  carrier: string;
};

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Reads an order resource. The status counts as shipped only with a tracking number (the customer
 * is told where the parcel is). TODO(verify-shoprenter-field): `orderStatus`, `trackingCode`,
 * `shippingMethodName` — names taken from the documentation, not from a live shop.
 */
export function parseShoprenterOrder(
  json: unknown,
  cfg: Pick<ShoprenterConfig, 'shippedStatuses' | 'cancelledStatuses'>,
): SupplierOrderState {
  const o = (json ?? {}) as Record<string, unknown>;
  const status = refId(o.orderStatus);
  const names = [status, clean(o.orderStatusName, 60)].filter(Boolean).map((s) => s.toLowerCase());
  const among = (list: string[]) => list.some((s) => names.includes(s.toLowerCase()));
  const trackingNumber = clean(o.trackingCode, 100);
  const kind = among(cfg.cancelledStatuses)
    ? 'cancelled'
    : among(cfg.shippedStatuses) && trackingNumber
      ? 'shipped'
      : 'pending';
  return {
    kind,
    status: status || clean(o.orderStatusName, 60),
    trackingNumber,
    carrier: clean(o.shippingMethodName, 60),
  };
}

export type WebhookKind = 'order_confirm' | 'order_status_change';
export type WebhookEvent = { kind: WebhookKind; externalId: string };

/**
 * Webhook bodies carry little we can trust, so only the event name and the order id are read; the
 * current state is then fetched from the API. TODO(verify-shoprenter-field): payload shape.
 */
export function parseShoprenterWebhook(body: unknown): WebhookEvent[] {
  const list = Array.isArray(body) ? body : [body];
  const events: WebhookEvent[] = [];
  for (const raw of list) {
    const e = (raw ?? {}) as Record<string, unknown>;
    const kind = e.event ?? e.type ?? e.topic;
    if (kind !== 'order_confirm' && kind !== 'order_status_change') continue;
    const order = (e.order ?? e.data ?? {}) as Record<string, unknown>;
    const externalId = refId(order.id ?? order.href ?? e.orderId ?? e.id);
    if (externalId) events.push({ kind, externalId });
  }
  return events;
}
