/**
 * Supplier order forwarding rules (SPEC 6, S1.15). Pure functions: what goes to the supplier, the
 * order sheet, the retry schedule and the stock CSV check. Nothing here knows about the database,
 * the e-mail transport or the framework.
 */
import { parseCsv, toCsv, unescapeCell, type Delimiter } from './csv';

export type ForwardItem = {
  /** Our own SKU, always present. */
  sku: string;
  /** The supplier's SKU; empty until the product is mapped. */
  supplierSku: string;
  name: string;
  variantLabel: string;
  quantity: number;
};

/**
 * What the supplier needs to pack and ship: the Romanian consumer's address and the items. There is
 * deliberately no billing or company data: the supplier invoices us, not the customer.
 */
export type ForwardOrderPayload = {
  /** Our order number; the idempotency key of the forwarding. */
  orderNumber: number;
  recipient: {
    name: string;
    phone: string;
    email: string;
    county: string;
    city: string;
    street: string;
    details: string;
    postalCode: string;
  };
  items: ForwardItem[];
  /** Cash to collect on delivery, in bani; null for a paid order. */
  codAmountBani: number | null;
  currency: 'RON';
  note: string;
};

export type ForwardableOrder = {
  number: number;
  status: string;
  paymentMethod: 'CARD' | 'COD';
  paymentStatus: string;
  totalBani: number;
  supplierForwardedAt: Date | null;
  shipFirstName: string;
  shipLastName: string;
  shipCounty: string;
  shipCity: string;
  shipStreet: string;
  shipDetails: string | null;
  shipPostalCode: string;
  phone: string;
  email: string;
  items: {
    sku: string;
    supplierSku: string | null;
    name: string;
    variantLabel: string | null;
    quantity: number;
  }[];
};

export function buildForwardPayload(order: ForwardableOrder, note = ''): ForwardOrderPayload {
  return {
    orderNumber: order.number,
    recipient: {
      name: `${order.shipFirstName} ${order.shipLastName}`.trim(),
      phone: order.phone,
      email: order.email,
      county: order.shipCounty,
      city: order.shipCity,
      street: order.shipStreet,
      details: order.shipDetails ?? '',
      postalCode: order.shipPostalCode,
    },
    items: order.items.map((i) => ({
      sku: i.sku,
      supplierSku: i.supplierSku ?? '',
      name: i.name,
      variantLabel: i.variantLabel ?? '',
      quantity: i.quantity,
    })),
    codAmountBani: order.paymentMethod === 'COD' ? order.totalBani : null,
    currency: 'RON',
    note,
  };
}

export type ForwardRefusal =
  'not_confirmed' | 'already_forwarded' | 'payment_required' | 'no_items';

/**
 * Whether an order may go to the supplier. Only a confirmed order is forwarded, a card order only
 * once it is paid, and an order that already went out never goes out again.
 */
export function canForward(
  order: Pick<
    ForwardableOrder,
    'status' | 'paymentMethod' | 'paymentStatus' | 'supplierForwardedAt'
  > & { items: unknown[] },
): { ok: true } | { ok: false; reason: ForwardRefusal } {
  if (order.supplierForwardedAt) return { ok: false, reason: 'already_forwarded' };
  if (order.status !== 'CONFIRMED') return { ok: false, reason: 'not_confirmed' };
  if (
    order.paymentMethod === 'CARD' &&
    order.paymentStatus !== 'PAID' &&
    order.paymentStatus !== 'PARTIALLY_REFUNDED'
  )
    return { ok: false, reason: 'payment_required' };
  if (order.items.length === 0) return { ok: false, reason: 'no_items' };
  return { ok: true };
}

// ───────────── Retry schedule ─────────────

export const FORWARD_MAX_ATTEMPTS = 5;
const MINUTE = 60_000;
/** Waiting time after the 1st, 2nd, … failed attempt: exponential, capped at six hours. */
const BACKOFF_MS = [1 * MINUTE, 10 * MINUTE, 60 * MINUTE, 6 * 60 * MINUTE] as const;

/** Delay before the next attempt after `attempts` failures, or null once the attempts are used up. */
export function forwardRetryDelayMs(attempts: number): number | null {
  if (attempts >= FORWARD_MAX_ATTEMPTS) return null;
  return BACKOFF_MS[Math.min(Math.max(attempts, 1), BACKOFF_MS.length) - 1] ?? null;
}

// ───────────── Order sheet ─────────────

const money = (bani: number) =>
  `${Math.trunc(bani / 100)},${String(Math.abs(bani) % 100).padStart(2, '0')}`;

/** The supplier order sheet as CSV (`;`, BOM): one header block, then one row per item. */
export function orderSheetCsv(p: ForwardOrderPayload): string {
  const r = p.recipient;
  const rows: string[][] = [
    [
      'order_number',
      'recipient',
      'phone',
      'email',
      'county',
      'city',
      'street',
      'details',
      'postal_code',
      'cod_ron',
      'note',
    ],
    [
      String(p.orderNumber),
      r.name,
      r.phone,
      r.email,
      r.county,
      r.city,
      r.street,
      r.details,
      r.postalCode,
      p.codAmountBani === null ? '' : money(p.codAmountBani),
      p.note,
    ],
    [],
    ['supplier_sku', 'sku', 'name', 'variant', 'quantity'],
    ...p.items.map((i) => [i.supplierSku, i.sku, i.name, i.variantLabel, String(i.quantity)]),
  ];
  return toCsv(rows);
}

/** Plain-text body for the supplier e-mail (the HTML version is built from the same lines). */
export function orderSheetLines(p: ForwardOrderPayload): string[] {
  const r = p.recipient;
  const lines = [
    `Order ${p.orderNumber}`,
    '',
    `${r.name}`,
    `${r.street}${r.details ? `, ${r.details}` : ''}`,
    `${r.postalCode} ${r.city}, ${r.county}, Romania`,
    `Tel: ${r.phone}`,
    `E-mail: ${r.email}`,
    '',
    ...p.items.map(
      (i) =>
        `${i.quantity} × ${i.name}${i.variantLabel ? ` (${i.variantLabel})` : ''} – SKU ${i.supplierSku || i.sku}`,
    ),
  ];
  if (p.codAmountBani !== null) lines.push('', `Cash on delivery: ${money(p.codAmountBani)} RON`);
  if (p.note) lines.push('', p.note);
  return lines;
}

// ───────────── Stock CSV ─────────────

export type StockRow = { sku: string; quantity: number };
export type StockCsvResult = {
  rows: StockRow[];
  errors: { line: number; code: 'missing_sku' | 'invalid_quantity' | 'duplicate_sku' }[];
  /** False when the header has no SKU/quantity columns. */
  header: boolean;
};

const SKU_HEADERS = ['sku', 'supplier_sku', 'suppliersku', 'cikkszam', 'cikkszám', 'cod'];
const QTY_HEADERS = [
  'quantity',
  'qty',
  'stock',
  'keszlet',
  'készlet',
  'mennyiseg',
  'mennyiség',
  'stoc',
];

/**
 * Reads a supplier stock file: a header row naming a SKU and a quantity column (any order, any of
 * `,` `;` tab), then one row per product. A bad row is reported and skipped; the rest is usable.
 */
export function parseStockCsv(text: string, delimiter?: Delimiter): StockCsvResult {
  const parsed = parseCsv(text, delimiter);
  const [head, ...body] = parsed.rows;
  const result: StockCsvResult = { rows: [], errors: [], header: false };
  if (!head) return result;
  const names = head.map((h) => h.trim().toLowerCase());
  const skuAt = names.findIndex((n) => SKU_HEADERS.includes(n));
  const qtyAt = names.findIndex((n) => QTY_HEADERS.includes(n));
  if (skuAt < 0 || qtyAt < 0) return result;
  result.header = true;
  const seen = new Set<string>();
  body.forEach((cells, i) => {
    if (cells.every((c) => !c.trim())) return;
    const line = i + 2;
    const sku = unescapeCell((cells[skuAt] ?? '').trim());
    const rawQty = (cells[qtyAt] ?? '').trim();
    if (!sku) return void result.errors.push({ line, code: 'missing_sku' });
    if (!/^\d{1,6}$/.test(rawQty))
      return void result.errors.push({ line, code: 'invalid_quantity' });
    if (seen.has(sku)) return void result.errors.push({ line, code: 'duplicate_sku' });
    seen.add(sku);
    result.rows.push({ sku, quantity: Number(rawQty) });
  });
  return result;
}

// ───────────── Supplier connection form ─────────────

export const SUPPLIER_ADAPTER_IDS = ['manual', 'email', 'feed', 'shoprenter'] as const;
export type SupplierAdapterId = (typeof SUPPLIER_ADAPTER_IDS)[number];

export type SupplierConfigInput = { adapterId: string; email: string; autoForward: boolean };
export type SupplierConfig = { adapterId: SupplierAdapterId; email: string; autoForward: boolean };
export type SupplierConfigErrors = Partial<Record<'adapterId' | 'email', 'invalid' | 'required'>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** The e-mail address is required for the e-mail mode and checked whenever it is given. */
export function validateSupplierConfig(
  i: SupplierConfigInput,
): { ok: true; data: SupplierConfig } | { ok: false; errors: SupplierConfigErrors } {
  const errors: SupplierConfigErrors = {};
  const adapterId = (SUPPLIER_ADAPTER_IDS as readonly string[]).includes(i.adapterId)
    ? (i.adapterId as SupplierAdapterId)
    : null;
  if (!adapterId) errors.adapterId = 'invalid';
  const email = i.email.trim();
  if (adapterId === 'email' && !email) errors.email = 'required';
  else if (email && (email.length > 160 || !EMAIL.test(email))) errors.email = 'invalid';
  if (!adapterId || Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, data: { adapterId, email, autoForward: i.autoForward } };
}

/** The stored connection row (or none yet) as a config; manual with automatic forwarding off by default. */
export function readSupplierConfig(
  row: { adapterId: string; config: unknown } | null | undefined,
): SupplierConfig {
  const c = (row?.config ?? {}) as Record<string, unknown>;
  const adapterId = (SUPPLIER_ADAPTER_IDS as readonly string[]).includes(row?.adapterId ?? '')
    ? (row!.adapterId as SupplierAdapterId)
    : 'manual';
  return {
    adapterId,
    email: typeof c.email === 'string' ? c.email : '',
    autoForward: c.autoForward === true,
  };
}
