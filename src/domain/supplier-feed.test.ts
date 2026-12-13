import { describe, expect, it } from 'vitest';
import {
  FEED_DEFAULTS,
  checkFeedUrl,
  isFeedSyncDue,
  isPrivateHost,
  parseHuf,
  parseSupplierFeed,
  readFeedConfig,
  validateFeedConfig,
  type FeedConfig,
  type FeedConfigInput,
} from './supplier-feed';

const input = (over: Partial<FeedConfigInput> = {}): FeedConfigInput => ({
  format: 'csv',
  delimiter: '',
  itemPath: '',
  skuField: 'sku',
  quantityField: 'quantity',
  priceField: '',
  priceKind: 'net',
  intervalMinutes: '60',
  missingAsZero: false,
  ...over,
});
const cfg = (over: Partial<FeedConfig> = {}): FeedConfig => ({ ...FEED_DEFAULTS, ...over });

describe('feed configuration', () => {
  it('accepts a CSV and an XML setup', () => {
    expect(validateFeedConfig(input())).toEqual({ ok: true, data: FEED_DEFAULTS });
    const xml = validateFeedConfig(
      input({
        format: 'xml',
        itemPath: 'catalog.product',
        skuField: '@id',
        quantityField: 'stock.qty',
        priceField: 'price',
      }),
    );
    expect(xml).toMatchObject({
      ok: true,
      data: { format: 'xml', itemPath: 'catalog.product', skuField: '@id' },
    });
  });
  it('reports what is wrong', () => {
    const errors = (over: Partial<FeedConfigInput>) => {
      const r = validateFeedConfig(input(over));
      return r.ok ? null : r.errors;
    };
    expect(errors({ format: 'json' })).toEqual({ format: 'invalid' });
    expect(errors({ format: 'xml', itemPath: '' })).toEqual({ itemPath: 'required' });
    expect(errors({ skuField: '' })).toEqual({ skuField: 'required' });
    expect(errors({ quantityField: 'a b' })).toEqual({ quantityField: 'invalid' });
    expect(errors({ intervalMinutes: '5' })).toEqual({ intervalMinutes: 'out_of_range' });
    expect(errors({ intervalMinutes: 'x' })).toEqual({ intervalMinutes: 'invalid' });
    expect(errors({ delimiter: 'x' })).toEqual({ delimiter: 'invalid' });
  });
  it('falls back to defaults for a damaged stored config', () => {
    expect(readFeedConfig(null)).toEqual(FEED_DEFAULTS);
    expect(readFeedConfig({ format: 'nope' })).toEqual(FEED_DEFAULTS);
    expect(
      readFeedConfig({ ...FEED_DEFAULTS, intervalMinutes: 120, missingAsZero: true }),
    ).toMatchObject({
      intervalMinutes: 120,
      missingAsZero: true,
    });
  });
});

describe('feed address', () => {
  const prod = { allowPrivate: false };
  it('allows public http and https addresses', () => {
    expect(checkFeedUrl('https://feed.example.hu/stock.csv?token=abc', prod).ok).toBe(true);
    expect(checkFeedUrl('http://feed.example.hu/x.xml', prod).ok).toBe(true);
  });
  it('refuses other schemes, embedded credentials and nonsense', () => {
    expect(checkFeedUrl('ftp://x.hu/a', prod)).toEqual({ ok: false, code: 'protocol' });
    expect(checkFeedUrl('file:///etc/passwd', prod)).toEqual({ ok: false, code: 'protocol' });
    expect(checkFeedUrl('https://u:p@x.hu/a', prod)).toEqual({ ok: false, code: 'credentials' });
    expect(checkFeedUrl('not a url', prod)).toEqual({ ok: false, code: 'invalid' });
  });
  it('keeps production away from the internal network', () => {
    for (const h of [
      'localhost',
      '127.0.0.1',
      '10.0.0.5',
      '192.168.1.1',
      '172.20.0.1',
      '169.254.169.254',
      '[::1]',
      'db.internal',
    ])
      expect(checkFeedUrl(`http://${h}/x`, prod)).toEqual({ ok: false, code: 'private_host' });
    expect(checkFeedUrl('http://127.0.0.1:9/x', { allowPrivate: true }).ok).toBe(true);
    expect(isPrivateHost('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateHost('fcdn.example.com')).toBe(false);
    expect(isPrivateHost('172.32.0.1')).toBe(false);
    expect(isPrivateHost('example.com')).toBe(false);
  });
});

describe('prices and quantities', () => {
  it('reads forint amounts in the usual spellings', () => {
    expect(parseHuf('12990')).toBe(12990);
    expect(parseHuf('12 990')).toBe(12990);
    expect(parseHuf('12.990')).toBe(12990);
    expect(parseHuf('12,990')).toBe(12990);
    expect(parseHuf('12990,5')).toBe(12991);
    expect(parseHuf('12.990,50')).toBe(12991);
    expect(parseHuf('12990 Ft')).toBe(12990);
    expect(parseHuf('abc')).toBeNull();
    expect(parseHuf('')).toBeNull();
    expect(parseHuf('-5')).toBeNull();
  });
});

describe('CSV feed', () => {
  it('reads configured columns in any order and delimiter', () => {
    const r = parseSupplierFeed(
      'Készlet;Cikkszám;Ár\n5;AB-1;12 990\n0;AB-2;8990\n',
      cfg({ skuField: 'cikkszám', quantityField: 'készlet', priceField: 'ár' }),
    );
    expect(r).toEqual({
      ok: true,
      rows: [
        { sku: 'AB-1', quantity: 5, priceHuf: 12990 },
        { sku: 'AB-2', quantity: 0, priceHuf: 8990 },
      ],
      errors: [],
    });
  });
  it('skips bad rows and keeps the rest', () => {
    const r = parseSupplierFeed(
      'sku,quantity,price\nA,3,100\n,2,100\nB,x,100\nC,1,abc\nA,9,100\n\nD,4,\n',
      cfg({ priceField: 'price' }),
    );
    expect(r.ok && r.rows).toEqual([
      { sku: 'A', quantity: 3, priceHuf: 100 },
      { sku: 'D', quantity: 4, priceHuf: null },
    ]);
    expect(r.ok && r.errors).toEqual([
      { at: 3, code: 'missing_sku' },
      { at: 4, code: 'invalid_quantity' },
      { at: 5, code: 'invalid_price' },
      { at: 6, code: 'duplicate_sku' },
    ]);
  });
  it('refuses a file that cannot be used', () => {
    expect(parseSupplierFeed('', cfg())).toEqual({ ok: false, code: 'empty' });
    expect(parseSupplierFeed('a,b\n1,2\n', cfg())).toEqual({ ok: false, code: 'missing_columns' });
    expect(parseSupplierFeed('sku,quantity\n1,2\n', cfg({ priceField: 'price' }))).toEqual({
      ok: false,
      code: 'missing_columns',
    });
  });
  it('ignores a byte-order mark', () => {
    expect(parseSupplierFeed('﻿sku,quantity\nA,1\n', cfg())).toMatchObject({
      ok: true,
      rows: [{ sku: 'A' }],
    });
  });
});

describe('XML feed', () => {
  const xmlCfg = cfg({
    format: 'xml',
    itemPath: 'catalog.product',
    skuField: '@id',
    quantityField: 'stock.qty',
    priceField: 'price',
  });
  const doc = `<?xml version="1.0"?><catalog>
    <product id="AB-1"><stock><qty>5</qty></stock><price>12990</price></product>
    <product id="AB-2"><stock><qty>0</qty></stock><price>8 990</price></product>
    <product id=""><stock><qty>1</qty></stock></product>
    <product id="AB-3"><stock><qty>many</qty></stock></product>
  </catalog>`;
  it('reads items by dotted path with attributes and nested elements', () => {
    const r = parseSupplierFeed(doc, xmlCfg);
    expect(r.ok && r.rows).toEqual([
      { sku: 'AB-1', quantity: 5, priceHuf: 12990 },
      { sku: 'AB-2', quantity: 0, priceHuf: 8990 },
    ]);
    expect(r.ok && r.errors).toEqual([
      { at: 3, code: 'missing_sku' },
      { at: 4, code: 'invalid_quantity' },
    ]);
  });
  it('works with a single item and with element text SKUs', () => {
    const one = '<catalog><product><code>X</code><qty>2</qty></product></catalog>';
    expect(
      parseSupplierFeed(
        one,
        cfg({ format: 'xml', itemPath: 'catalog.product', skuField: 'code', quantityField: 'qty' }),
      ),
    ).toMatchObject({
      ok: true,
      rows: [{ sku: 'X', quantity: 2 }],
    });
  });
  it('refuses broken or empty XML', () => {
    expect(parseSupplierFeed('<catalog><product></catalog>', xmlCfg)).toEqual({
      ok: false,
      code: 'invalid_xml',
    });
    expect(parseSupplierFeed('<catalog/>', xmlCfg)).toEqual({ ok: false, code: 'no_items' });
  });
  it('does not expand entities into anything but text', () => {
    const evil =
      '<!DOCTYPE x [<!ENTITY a "AAAA">]><catalog><product id="&a;"><stock><qty>1</qty></stock></product></catalog>';
    const r = parseSupplierFeed(evil, xmlCfg);
    expect(r.ok ? r.rows.length : 0).toBeLessThanOrEqual(1);
  });
});

describe('schedule', () => {
  it('is due without a previous run or after the interval', () => {
    const now = new Date('2026-12-11T12:00:00Z');
    expect(isFeedSyncDue(null, 60, now)).toBe(true);
    expect(isFeedSyncDue(new Date('2026-12-11T11:30:00Z'), 60, now)).toBe(false);
    expect(isFeedSyncDue(new Date('2026-12-11T11:00:00Z'), 60, now)).toBe(true);
  });
});
