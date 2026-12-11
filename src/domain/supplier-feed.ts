/**
 * The supplier's stock/price feed (SPEC 6.2 FeedAdapter): configuration, URL safety and reading a
 * CSV or XML file into rows. Pure: no network, no database. A bad row is reported and skipped; only
 * a file that cannot be read at all is a failure.
 */
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { parseCsv, unescapeCell, type Delimiter } from './csv';

export const FEED_FORMATS = ['csv', 'xml'] as const;
export type FeedFormat = (typeof FEED_FORMATS)[number];
export const FEED_DELIMITERS = [',', ';', '\t'] as const;
export const PRICE_KINDS = ['net', 'gross'] as const;
export type PriceKind = (typeof PRICE_KINDS)[number];

export type FeedConfig = {
  format: FeedFormat;
  /** CSV only; empty means "detect". */
  delimiter: Delimiter | '';
  /** XML only: dotted path to the repeating item, e.g. `catalog.product`. */
  itemPath: string;
  /** Column name (CSV) or dotted path inside an item (XML; `@id` reads an attribute). */
  skuField: string;
  quantityField: string;
  /** Empty: the feed carries no price. */
  priceField: string;
  /** Whether the price in the feed is net or gross (HUF). */
  priceKind: PriceKind;
  intervalMinutes: number;
  /** A product mapped to a supplier SKU that is missing from the feed is set to 0 stock. */
  missingAsZero: boolean;
};

export const FEED_DEFAULTS: FeedConfig = {
  format: 'csv',
  delimiter: '',
  itemPath: '',
  skuField: 'sku',
  quantityField: 'quantity',
  priceField: '',
  priceKind: 'net',
  intervalMinutes: 60,
  missingAsZero: false,
};

export const MIN_INTERVAL_MINUTES = 15;
export const MAX_INTERVAL_MINUTES = 7 * 24 * 60;
export const FEED_MAX_ROWS = 50_000;

export type FeedConfigErrors = Partial<
  Record<
    | 'format'
    | 'delimiter'
    | 'itemPath'
    | 'skuField'
    | 'quantityField'
    | 'priceField'
    | 'intervalMinutes',
    'invalid' | 'required' | 'too_long' | 'out_of_range'
  >
>;

export type FeedConfigInput = {
  format: string;
  delimiter: string;
  itemPath: string;
  skuField: string;
  quantityField: string;
  priceField: string;
  priceKind: string;
  intervalMinutes: string;
  missingAsZero: boolean;
};

const FIELD = /^[^\s<>"'&]{1,80}$/u;
const FIELD_PATH = /^@?[\p{L}\p{N}_.:@-]{1,80}$/u;

export function validateFeedConfig(
  i: FeedConfigInput,
): { ok: true; data: FeedConfig } | { ok: false; errors: FeedConfigErrors } {
  const errors: FeedConfigErrors = {};
  const format = FEED_FORMATS.find((f) => f === i.format);
  if (!format) errors.format = 'invalid';
  const delimiter = i.delimiter === '' ? '' : FEED_DELIMITERS.find((d) => d === i.delimiter);
  if (delimiter === undefined) errors.delimiter = 'invalid';
  const itemPath = i.itemPath.trim();
  if (format === 'xml') {
    if (!itemPath) errors.itemPath = 'required';
    else if (!FIELD_PATH.test(itemPath)) errors.itemPath = 'invalid';
  }
  const skuField = i.skuField.trim();
  const quantityField = i.quantityField.trim();
  const priceField = i.priceField.trim();
  const checkField = (
    key: 'skuField' | 'quantityField' | 'priceField',
    v: string,
    required: boolean,
  ) => {
    if (!v) {
      if (required) errors[key] = 'required';
    } else if (v.length > 80) errors[key] = 'too_long';
    else if (!(format === 'xml' ? FIELD_PATH : FIELD).test(v)) errors[key] = 'invalid';
  };
  checkField('skuField', skuField, true);
  checkField('quantityField', quantityField, true);
  checkField('priceField', priceField, false);
  const minutes = /^\d{1,6}$/.test(i.intervalMinutes.trim()) ? Number(i.intervalMinutes) : NaN;
  if (Number.isNaN(minutes)) errors.intervalMinutes = 'invalid';
  else if (minutes < MIN_INTERVAL_MINUTES || minutes > MAX_INTERVAL_MINUTES)
    errors.intervalMinutes = 'out_of_range';
  const priceKind = PRICE_KINDS.find((k) => k === i.priceKind) ?? 'net';
  if (Object.keys(errors).length || !format || delimiter === undefined)
    return { ok: false, errors };
  return {
    ok: true,
    data: {
      format,
      delimiter,
      itemPath,
      skuField,
      quantityField,
      priceField,
      priceKind,
      intervalMinutes: minutes,
      missingAsZero: i.missingAsZero,
    },
  };
}

/** Reads the stored config back, falling back to defaults for anything missing or wrong. */
export function readFeedConfig(raw: unknown): FeedConfig {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const v = validateFeedConfig({
    format: String(o.format ?? FEED_DEFAULTS.format),
    delimiter: String(o.delimiter ?? FEED_DEFAULTS.delimiter),
    itemPath: String(o.itemPath ?? FEED_DEFAULTS.itemPath),
    skuField: String(o.skuField ?? FEED_DEFAULTS.skuField),
    quantityField: String(o.quantityField ?? FEED_DEFAULTS.quantityField),
    priceField: String(o.priceField ?? FEED_DEFAULTS.priceField),
    priceKind: String(o.priceKind ?? FEED_DEFAULTS.priceKind),
    intervalMinutes: String(o.intervalMinutes ?? FEED_DEFAULTS.intervalMinutes),
    missingAsZero: o.missingAsZero === true,
  });
  return v.ok ? v.data : FEED_DEFAULTS;
}

// ───────────── URL ─────────────

export type FeedUrlCheck =
  | { ok: true; url: URL }
  | { ok: false; code: 'invalid' | 'protocol' | 'credentials' | 'private_host' };

const PRIVATE_V4 = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\./,
];

/** True for names and addresses that point inside the server's own network. */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  )
    return true;
  if (h.includes(':')) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
    if (mapped) return PRIVATE_V4.some((re) => re.test(mapped[1]!));
    return h === '::1' || h === '::' || /^f[cd]/.test(h) || h.startsWith('fe80');
  }
  return PRIVATE_V4.some((re) => re.test(h));
}

/**
 * A feed address: http(s) only, no user:password in it (use the header field), and in production
 * nothing that points inside the server's own network.
 */
export function checkFeedUrl(raw: string, opts: { allowPrivate: boolean }): FeedUrlCheck {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, code: 'invalid' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, code: 'protocol' };
  if (url.username || url.password) return { ok: false, code: 'credentials' };
  if (!opts.allowPrivate && isPrivateHost(url.hostname)) return { ok: false, code: 'private_host' };
  return { ok: true, url };
}

// ───────────── Reading the file ─────────────

export type FeedRow = { sku: string; quantity: number; priceHuf: number | null };
export type FeedRowError = {
  /** CSV line number (1 = header) or XML item number (1-based). */
  at: number;
  code: 'missing_sku' | 'invalid_quantity' | 'invalid_price' | 'duplicate_sku';
};
export type FeedParseResult =
  | { ok: false; code: 'empty' | 'invalid_xml' | 'no_items' | 'missing_columns' | 'too_many_rows' }
  | { ok: true; rows: FeedRow[]; errors: FeedRowError[] };

/** "12 990", "12990", "12.990,50", "12990.5" → whole forints; anything else → null. */
export function parseHuf(raw: string): number | null {
  let s = raw.replace(/[\s ]/g, '').replace(/(ft|huf)$/i, '');
  if (!s) return null;
  if (s.includes(',') && s.includes('.')) {
    const dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    s = s
      .split(dec === ',' ? '.' : ',')
      .join('')
      .replace(dec, '.');
  } else if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  if (!/^\d{1,9}(\.\d{1,4})?$/.test(s)) return null;
  return Math.round(Number(s));
}

const parseQuantity = (raw: string): number | null => {
  const s = raw.trim();
  const m = /^(\d{1,6})(?:[.,]0+)?$/.exec(s);
  return m ? Number(m[1]) : null;
};

function collect(
  items: { at: number; sku: string; qty: string; price: string | null }[],
  cfg: FeedConfig,
): { rows: FeedRow[]; errors: FeedRowError[] } {
  const rows: FeedRow[] = [];
  const errors: FeedRowError[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const sku = it.sku.trim();
    if (!sku) {
      errors.push({ at: it.at, code: 'missing_sku' });
      continue;
    }
    const quantity = parseQuantity(it.qty);
    if (quantity === null) {
      errors.push({ at: it.at, code: 'invalid_quantity' });
      continue;
    }
    let priceHuf: number | null = null;
    if (cfg.priceField && it.price !== null && it.price.trim() !== '') {
      priceHuf = parseHuf(it.price);
      if (priceHuf === null) {
        errors.push({ at: it.at, code: 'invalid_price' });
        continue;
      }
    }
    if (seen.has(sku)) {
      errors.push({ at: it.at, code: 'duplicate_sku' });
      continue;
    }
    seen.add(sku);
    rows.push({ sku, quantity, priceHuf });
  }
  return { rows, errors };
}

function parseCsvFeed(text: string, cfg: FeedConfig): FeedParseResult {
  const parsed = parseCsv(text, cfg.delimiter || undefined);
  const [head, ...body] = parsed.rows;
  if (!head) return { ok: false, code: 'empty' };
  const names = head.map((h) => h.trim().toLowerCase());
  const at = (field: string) => names.indexOf(field.trim().toLowerCase());
  const skuAt = at(cfg.skuField);
  const qtyAt = at(cfg.quantityField);
  const priceAt = cfg.priceField ? at(cfg.priceField) : -1;
  if (skuAt < 0 || qtyAt < 0 || (cfg.priceField && priceAt < 0))
    return { ok: false, code: 'missing_columns' };
  if (body.length > FEED_MAX_ROWS) return { ok: false, code: 'too_many_rows' };
  const items = body.flatMap((cells, i) =>
    cells.every((c) => !c.trim())
      ? []
      : [
          {
            at: i + 2,
            sku: unescapeCell(cells[skuAt] ?? ''),
            qty: cells[qtyAt] ?? '',
            price: priceAt >= 0 ? (cells[priceAt] ?? '') : null,
          },
        ],
  );
  return { ok: true, ...collect(items, cfg) };
}

type XmlNode = Record<string, unknown> | string | number | boolean | null | undefined;

/** `a.b.c` into nested objects; arrays are flattened at every step. `@id` is an attribute. */
function nodesAt(root: XmlNode, path: string): XmlNode[] {
  let current: XmlNode[] = [root];
  for (const part of path.split('.').filter(Boolean)) {
    const key = part.startsWith('@') ? `@_${part.slice(1)}` : part;
    current = current.flatMap((n) => {
      if (n === null || typeof n !== 'object') return [];
      const v = (n as Record<string, unknown>)[key];
      return (Array.isArray(v) ? v : v === undefined ? [] : [v]) as XmlNode[];
    });
  }
  return current;
}

function textOf(n: XmlNode | undefined): string {
  if (n === null || n === undefined) return '';
  if (typeof n === 'object') {
    const t = (n as Record<string, unknown>)['#text'];
    return t === undefined || t === null ? '' : String(t);
  }
  return String(n);
}

function parseXmlFeed(text: string, cfg: FeedConfig): FeedParseResult {
  if (XMLValidator.validate(text) !== true) return { ok: false, code: 'invalid_xml' };
  const doc = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: true,
  }).parse(text) as XmlNode;
  const items = nodesAt(doc, cfg.itemPath);
  if (items.length === 0) return { ok: false, code: 'no_items' };
  if (items.length > FEED_MAX_ROWS) return { ok: false, code: 'too_many_rows' };
  const read = (item: XmlNode, field: string) => textOf(nodesAt(item, field)[0]);
  return {
    ok: true,
    ...collect(
      items.map((item, i) => ({
        at: i + 1,
        sku: read(item, cfg.skuField),
        qty: read(item, cfg.quantityField),
        price: cfg.priceField ? read(item, cfg.priceField) : null,
      })),
      cfg,
    ),
  };
}

export function parseSupplierFeed(text: string, cfg: FeedConfig): FeedParseResult {
  const body = text.replace(/^﻿/, '');
  if (!body.trim()) return { ok: false, code: 'empty' };
  return cfg.format === 'xml' ? parseXmlFeed(body, cfg) : parseCsvFeed(body, cfg);
}

// ───────────── Schedule ─────────────

export function isFeedSyncDue(last: Date | null, intervalMinutes: number, now: Date): boolean {
  if (!last) return true;
  return now.getTime() - last.getTime() >= intervalMinutes * 60_000;
}

/** Net price of a feed price: gross prices carry the supplier's VAT (27%), which the shop never claims back. */
export const priceColumns = (
  priceHuf: number,
  kind: PriceKind,
): { supplierPriceNetHuf?: number; supplierPriceGrossHuf?: number } =>
  kind === 'gross' ? { supplierPriceGrossHuf: priceHuf } : { supplierPriceNetHuf: priceHuf };
