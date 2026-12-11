import { describe, expect, it } from 'vitest';
import { emptyFormInput } from './product-form';
import {
  IMPORT_FIELDS,
  autoMapping,
  formToRow,
  rowToForm,
  type ImportLookups,
} from './product-import';

const lookups: ImportLookups = {
  categoryIdByKey: new Map([
    ['backpacks', 'c1'],
    ['travel', 'c2'],
  ]),
  categoryKeyById: new Map([
    ['c1', 'backpacks'],
    ['c2', 'travel'],
  ]),
  supplierIdByCode: new Map([['zellia', 's1']]),
  supplierCodeById: new Map([['s1', 'zellia']]),
};

describe('autoMapping', () => {
  it('maps headers regardless of case, spaces and dashes; unknown headers stay unmapped', () => {
    expect(autoMapping(['SKU', 'Name RO', 'name-hu', 'Price', 'colour'])).toEqual([
      'sku',
      'name_ro',
      'name_hu',
      'price',
      null,
    ]);
  });
  it('maps every field from its own key', () => {
    expect(autoMapping(IMPORT_FIELDS.map((f) => f.key))).toEqual(IMPORT_FIELDS.map((f) => f.key));
  });
  it('maps a field only once (first column wins)', () => {
    expect(autoMapping(['sku', 'SKU'])).toEqual(['sku', null]);
  });
});

describe('rowToForm', () => {
  const base = emptyFormInput();

  it('fills a new product from mapped columns, ignoring empty cells', () => {
    const r = rowToForm(
      base,
      {
        sku: 'A-1',
        brand: 'Peterson',
        status: 'active',
        price: '129,99',
        name_ro: 'Rucsac',
        name_hu: 'Hátizsák',
        name_en: '',
        categories: 'backpacks|travel',
        packaging: 'carton:120|pe:5',
        out_of_stock: 'preorder',
        supplier: 'zellia',
      },
      lookups,
    );
    expect(r.errors).toEqual([]);
    expect(r.form).toMatchObject({
      sku: 'A-1',
      status: 'ACTIVE',
      price: '129,99',
      categoryIds: ['c1', 'c2'],
      primaryCategoryId: 'c1',
      outOfStockBehavior: 'PREORDER',
      supplierId: 's1',
      packaging: [
        { material: 'carton', grams: '120' },
        { material: 'pe', grams: '5' },
      ],
    });
    expect(r.form.translations.ro.name).toBe('Rucsac');
    expect(r.form.translations.en.name).toBe('');
  });

  it('keeps existing values when a mapped cell is empty and overwrites when it is not', () => {
    const existing = { ...base, sku: 'A-1', brand: 'Old', price: '10,00' };
    const r = rowToForm(existing, { sku: 'A-1', brand: '', price: '12,50' }, lookups);
    expect(r.form.brand).toBe('Old');
    expect(r.form.price).toBe('12,50');
  });

  it('reports unknown categories, suppliers, statuses and malformed packaging per field', () => {
    const r = rowToForm(
      base,
      {
        sku: 'A-1',
        categories: 'backpacks|nope',
        supplier: 'who',
        status: 'maybe',
        out_of_stock: 'x',
        packaging: 'carton',
      },
      lookups,
    );
    expect(r.errors).toEqual(
      expect.arrayContaining([
        { field: 'categories', code: 'unknown_category', detail: 'nope' },
        { field: 'supplier', code: 'unknown_supplier', detail: 'who' },
        { field: 'status', code: 'invalid' },
        { field: 'out_of_stock', code: 'invalid' },
        { field: 'packaging', code: 'invalid' },
      ]),
    );
  });
});

describe('formToRow', () => {
  it('round-trips through rowToForm for every field', () => {
    const form = emptyFormInput();
    Object.assign(form, {
      sku: 'RT-1',
      manufacturerSku: 'M-9',
      brand: 'Zellia',
      status: 'ACTIVE',
      categoryIds: ['c2', 'c1'],
      primaryCategoryId: 'c2',
      price: '99,90',
      compareAtPrice: '129,00',
      supplierId: 's1',
      stockBuffer: '2',
      outOfStockBehavior: 'HIDE',
      heightCm: '45',
      packaging: [{ material: 'carton', grams: '120' }],
    });
    form.translations.ro.name = 'Nume; cu "ghilimele"';
    form.translations.hu.descriptionLong = 'Sor 1\nSor 2';
    const row = formToRow(form, lookups);
    expect(row.categories).toBe('travel|backpacks');
    const back = rowToForm(emptyFormInput(), row, lookups);
    expect(back.errors).toEqual([]);
    expect(back.form).toEqual({ ...form, attributes: {} });
  });
});
