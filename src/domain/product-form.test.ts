import { describe, expect, it } from 'vitest';
import { parseBani, validateProductForm, type ProductFormInput } from './product-form';

describe('parseBani', () => {
  it('reads Romanian and English decimals into integer bani', () => {
    expect(parseBani('129,99')).toBe(12_999);
    expect(parseBani('129.99')).toBe(12_999);
    expect(parseBani(' 1.299,50 ')).toBe(129_950);
    expect(parseBani('80')).toBe(8_000);
    expect(parseBani('0,5')).toBe(50);
  });
  it('rejects anything else', () => {
    expect(parseBani('')).toBeNull();
    expect(parseBani('abc')).toBeNull();
    expect(parseBani('12,999')).toBeNull();
    expect(parseBani('-5')).toBeNull();
  });
});

const base = (over: Partial<ProductFormInput> = {}): ProductFormInput => ({
  sku: 'TEST-01',
  manufacturerSku: '',
  brand: 'Peterson',
  status: 'DRAFT',
  variantGroupCode: '',
  categoryIds: [],
  primaryCategoryId: '',
  translations: {
    ro: {
      name: 'Geantă de test',
      slug: '',
      descriptionShort: '',
      descriptionLong: '',
      seoTitle: '',
      seoDescription: '',
      gpsrWarnings: '',
    },
    hu: {
      name: '',
      slug: '',
      descriptionShort: '',
      descriptionLong: '',
      seoTitle: '',
      seoDescription: '',
      gpsrWarnings: '',
    },
    en: {
      name: '',
      slug: '',
      descriptionShort: '',
      descriptionLong: '',
      seoTitle: '',
      seoDescription: '',
      gpsrWarnings: '',
    },
  },
  price: '129,99',
  compareAtPrice: '',
  marginPercentOverride: '',
  minMarginPercentOverride: '',
  supplierId: '',
  supplierSku: '',
  supplierProductId: '',
  supplierUrl: '',
  supplierPriceNetHuf: '',
  supplierPriceGrossHuf: '',
  stockBuffer: '0',
  outOfStockBehavior: 'SHOW_SOLD_OUT',
  heightCm: '',
  widthCm: '',
  depthCm: '',
  weightKg: '',
  volumeL: '',
  gpsrManufacturerName: '',
  gpsrManufacturerAddress: '',
  gpsrManufacturerEmail: '',
  seoCanonical: '',
  packaging: [],
  attributes: {},
  ...over,
});

describe('validateProductForm', () => {
  it('accepts a minimal product and derives the slug from the name', () => {
    const r = validateProductForm(base());
    expect(r.errors).toEqual({});
    expect(r.data?.priceBani).toBe(12_999);
    expect(r.data?.translations.ro).toMatchObject({
      name: 'Geantă de test',
      slug: 'geanta-de-test',
    });
    // empty hu/en are simply not stored (the shop falls back to Romanian)
    expect(r.data?.translations.hu).toBeNull();
    expect(r.data?.translations.en).toBeNull();
  });

  it('keeps an explicit slug, normalised', () => {
    const t = base().translations;
    const r = validateProductForm(
      base({ translations: { ...t, hu: { ...t.hu, name: 'Teszt táska', slug: 'Teszt Táska!' } } }),
    );
    expect(r.data?.translations.hu).toMatchObject({ name: 'Teszt táska', slug: 'teszt-taska' });
  });

  it('requires SKU, brand, a Romanian name and a price', () => {
    const t = base().translations;
    const r = validateProductForm(
      base({ sku: '', brand: '', price: '', translations: { ...t, ro: { ...t.ro, name: '' } } }),
    );
    expect(r.data).toBeNull();
    expect(r.errors).toMatchObject({
      sku: 'required',
      brand: 'required',
      price: 'required',
      'translations.ro.name': 'required',
    });
  });

  it('rejects a SKU with odd characters and a malformed price', () => {
    const r = validateProductForm(base({ sku: 'bad sku!', price: '12,999' }));
    expect(r.errors).toMatchObject({ sku: 'invalid', price: 'invalid' });
  });

  it('wants a compare-at price above the selling price', () => {
    expect(validateProductForm(base({ compareAtPrice: '100' })).errors.compareAtPrice).toBe(
      'invalid',
    );
    expect(validateProductForm(base({ compareAtPrice: '149,99' })).data?.compareAtPriceBani).toBe(
      14_999,
    );
  });

  it('checks the packaging rows (EPR)', () => {
    const r = validateProductForm(
      base({
        packaging: [
          { material: 'Carton', grams: '300' },
          { material: '', grams: '20' },
          { material: 'Plastic', grams: '0' },
        ],
      }),
    );
    expect(r.errors).toMatchObject({
      'packaging.1.material': 'required',
      'packaging.2.grams': 'invalid',
    });
    const ok = validateProductForm(base({ packaging: [{ material: 'Carton', grams: '300' }] }));
    expect(ok.data?.packaging).toEqual([{ material: 'Carton', grams: 300 }]);
  });

  it('validates numbers, URLs, e-mail and margin overrides', () => {
    const r = validateProductForm(
      base({
        stockBuffer: '-1',
        heightCm: 'x',
        supplierPriceNetHuf: '12.5',
        supplierUrl: 'javascript:alert(1)',
        gpsrManufacturerEmail: 'nope',
        marginPercentOverride: '120',
      }),
    );
    expect(r.errors).toMatchObject({
      stockBuffer: 'invalid',
      heightCm: 'invalid',
      supplierPriceNetHuf: 'invalid',
      supplierUrl: 'invalid',
      gpsrManufacturerEmail: 'invalid',
      marginPercentOverride: 'invalid',
    });
  });

  it('turns blank optional fields into nulls', () => {
    const d = validateProductForm(base()).data!;
    expect(d).toMatchObject({
      manufacturerSku: null,
      compareAtPriceBani: null,
      supplierPriceNetHuf: null,
      heightCm: null,
      marginPercentOverride: null,
      stockBuffer: 0,
      variantGroupCode: null,
      packaging: [],
    });
  });

  it('parses decimal dimensions with a comma', () => {
    expect(validateProductForm(base({ weightKg: '2,5', heightCm: '55' })).data).toMatchObject({
      weightKg: 2.5,
      heightCm: 55,
    });
  });
});
