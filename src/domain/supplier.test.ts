import { describe, expect, it } from 'vitest';
import {
  FORWARD_MAX_ATTEMPTS,
  buildForwardPayload,
  canForward,
  forwardRetryDelayMs,
  orderSheetCsv,
  orderSheetLines,
  parseStockCsv,
  readSupplierConfig,
  validateSupplierConfig,
  type ForwardableOrder,
} from './supplier';

const order = (over: Partial<ForwardableOrder> = {}): ForwardableOrder => ({
  number: 1042,
  status: 'CONFIRMED',
  paymentMethod: 'COD',
  paymentStatus: 'COD',
  totalBani: 25_998,
  supplierForwardedAt: null,
  shipFirstName: 'Ana',
  shipLastName: 'Popa',
  shipCounty: 'Cluj',
  shipCity: 'Cluj-Napoca',
  shipStreet: 'Str. Memorandumului 7',
  shipDetails: 'Ap. 12',
  shipPostalCode: '400114',
  phone: '+40712345678',
  email: 'ana@example.com',
  items: [
    {
      sku: 'PPB088-ALB-S',
      supplierSku: 'Z-088',
      name: 'Troler',
      variantLabel: 'Alb, S',
      quantity: 2,
    },
  ],
  ...over,
});

describe('buildForwardPayload', () => {
  it('carries the recipient and items, and the cash to collect for COD', () => {
    const p = buildForwardPayload(order());
    expect(p.orderNumber).toBe(1042);
    expect(p.recipient).toMatchObject({ name: 'Ana Popa', city: 'Cluj-Napoca', details: 'Ap. 12' });
    expect(p.items).toEqual([
      {
        sku: 'PPB088-ALB-S',
        supplierSku: 'Z-088',
        name: 'Troler',
        variantLabel: 'Alb, S',
        quantity: 2,
      },
    ]);
    expect(p.codAmountBani).toBe(25_998);
  });

  it('has no cash to collect for a card order and carries no billing or company data', () => {
    const p = buildForwardPayload(order({ paymentMethod: 'CARD', paymentStatus: 'PAID' }));
    expect(p.codAmountBani).toBeNull();
    expect(JSON.stringify(p)).not.toMatch(/billing|company|cui/i);
  });

  it('keeps an unmapped product with an empty supplier SKU instead of dropping it', () => {
    const p = buildForwardPayload(
      order({
        items: [{ sku: 'X', supplierSku: null, name: 'N', variantLabel: null, quantity: 1 }],
      }),
    );
    expect(p.items[0]).toMatchObject({ sku: 'X', supplierSku: '', variantLabel: '' });
  });
});

describe('canForward', () => {
  it('allows a confirmed COD order and a paid card order', () => {
    expect(canForward(order())).toEqual({ ok: true });
    expect(canForward(order({ paymentMethod: 'CARD', paymentStatus: 'PAID' }))).toEqual({
      ok: true,
    });
  });
  it('refuses an unpaid card order, a non-confirmed one and one already forwarded', () => {
    expect(canForward(order({ paymentMethod: 'CARD', paymentStatus: 'PENDING' }))).toEqual({
      ok: false,
      reason: 'payment_required',
    });
    expect(canForward(order({ status: 'NEW' }))).toEqual({ ok: false, reason: 'not_confirmed' });
    expect(canForward(order({ status: 'SHIPPED' }))).toEqual({
      ok: false,
      reason: 'not_confirmed',
    });
    expect(canForward(order({ supplierForwardedAt: new Date() }))).toEqual({
      ok: false,
      reason: 'already_forwarded',
    });
    expect(canForward(order({ items: [] }))).toEqual({ ok: false, reason: 'no_items' });
  });
});

describe('forwardRetryDelayMs', () => {
  it('backs off exponentially and stops after five attempts', () => {
    expect(forwardRetryDelayMs(1)).toBe(60_000);
    expect(forwardRetryDelayMs(2)).toBe(600_000);
    expect(forwardRetryDelayMs(3)).toBe(3_600_000);
    expect(forwardRetryDelayMs(4)).toBe(21_600_000);
    expect(FORWARD_MAX_ATTEMPTS).toBe(5);
    expect(forwardRetryDelayMs(5)).toBeNull();
    expect(forwardRetryDelayMs(9)).toBeNull();
  });
});

describe('order sheet', () => {
  it('writes an Excel-friendly CSV with the COD amount as lei', () => {
    const csv = orderSheetCsv(buildForwardPayload(order()));
    expect(csv.startsWith('﻿')).toBe(true);
    // a leading "+" is protected like any formula start (shared CSV rule)
    expect(csv).toContain("1042;Ana Popa;'+40712345678");
    expect(csv).toContain('259,98');
    expect(csv).toContain('Z-088;PPB088-ALB-S;Troler;Alb, S;2');
  });
  it('neutralises spreadsheet formulas in customer text', () => {
    const p = buildForwardPayload(order({ shipDetails: '=HYPERLINK("http://x")' }));
    expect(orderSheetCsv(p)).not.toMatch(/;=HYPERLINK/);
  });
  it('lists the address, items and cash in the e-mail body', () => {
    const lines = orderSheetLines(buildForwardPayload(order()));
    expect(lines).toContain('Ana Popa');
    expect(lines.join('\n')).toContain('2 × Troler (Alb, S) – SKU Z-088');
    expect(lines.join('\n')).toContain('Cash on delivery: 259,98 RON');
  });
});

describe('parseStockCsv', () => {
  it('reads a semicolon file with the columns in any order', () => {
    const r = parseStockCsv('stock;sku\n5;A-1\n0;B-2\n');
    expect(r.header).toBe(true);
    expect(r.rows).toEqual([
      { sku: 'A-1', quantity: 5 },
      { sku: 'B-2', quantity: 0 },
    ]);
  });
  it('reports bad rows by line and keeps the good ones', () => {
    const r = parseStockCsv('sku,quantity\nA-1,3\n,4\nB-2,x\nA-1,9\nC-3,-1\n');
    expect(r.rows).toEqual([{ sku: 'A-1', quantity: 3 }]);
    expect(r.errors).toEqual([
      { line: 3, code: 'missing_sku' },
      { line: 4, code: 'invalid_quantity' },
      { line: 5, code: 'duplicate_sku' },
      { line: 6, code: 'invalid_quantity' },
    ]);
  });
  it('rejects a file without a SKU and quantity header', () => {
    expect(parseStockCsv('name,price\nx,1\n')).toMatchObject({ header: false, rows: [] });
    expect(parseStockCsv('')).toMatchObject({ header: false, rows: [] });
  });
});

describe('supplier connection config', () => {
  it('needs an address for the e-mail mode and checks it', () => {
    expect(validateSupplierConfig({ adapterId: 'email', email: '', autoForward: true })).toEqual({
      ok: false,
      errors: { email: 'required' },
    });
    expect(
      validateSupplierConfig({ adapterId: 'email', email: 'nope', autoForward: false }),
    ).toEqual({
      ok: false,
      errors: { email: 'invalid' },
    });
    expect(validateSupplierConfig({ adapterId: 'manual', email: '', autoForward: false })).toEqual({
      ok: true,
      data: { adapterId: 'manual', email: '', autoForward: false },
    });
    expect(validateSupplierConfig({ adapterId: 'feed', email: '', autoForward: false })).toEqual({
      ok: true,
      data: { adapterId: 'feed', email: '', autoForward: false },
    });
    expect(
      validateSupplierConfig({ adapterId: 'shoprenter', email: '', autoForward: false }),
    ).toEqual({
      ok: true,
      data: { adapterId: 'shoprenter', email: '', autoForward: false },
    });
    expect(
      validateSupplierConfig({ adapterId: 'billingo', email: '', autoForward: false }),
    ).toEqual({
      ok: false,
      errors: { adapterId: 'invalid' },
    });
  });
  it('defaults to manual with automatic forwarding off', () => {
    expect(readSupplierConfig(null)).toEqual({
      adapterId: 'manual',
      email: '',
      autoForward: false,
    });
    expect(
      readSupplierConfig({ adapterId: 'email', config: { email: 'a@b.hu', autoForward: true } }),
    ).toEqual({ adapterId: 'email', email: 'a@b.hu', autoForward: true });
    expect(readSupplierConfig({ adapterId: 'shoprenter', config: {} }).adapterId).toBe(
      'shoprenter',
    );
    expect(readSupplierConfig({ adapterId: 'unknown', config: {} }).adapterId).toBe('manual');
  });
});
