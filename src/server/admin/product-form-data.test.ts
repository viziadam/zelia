import { describe, expect, it, vi } from 'vitest';

vi.mock('@/server/db', () => ({ prisma: {} }));
vi.mock('@/server/audit', () => ({ writeAudit: vi.fn() }));
vi.mock('@/server/files', () => ({
  deleteUploadByUrl: vi.fn(),
  saveImage: vi.fn(),
  sniffImage: vi.fn(),
  MAX_IMAGE_BYTES: 1,
}));

import { parseProductFormData } from './product-form-data';

describe('parseProductFormData', () => {
  it('reads scalars, translations, packaging rows and attributes', () => {
    const fd = new FormData();
    fd.set('sku', 'ABC-1');
    fd.set('price', '129,99');
    fd.set('status', 'ACTIVE');
    fd.set('tr.ro.name', 'Rucsac');
    fd.set('tr.hu.name', 'Hátizsák');
    fd.append('categoryIds', 'c1');
    fd.append('categoryIds', 'c2');
    fd.set('packaging.1.material', 'carton');
    fd.set('packaging.1.grams', '120');
    fd.set('packaging.0.material', 'pe');
    fd.set('packaging.0.grams', '5');
    fd.append('attr.a1.opt', 'o1');
    fd.append('attr.a1.opt', 'o2');
    fd.set('attr.a2.text', 'nylon');
    const f = parseProductFormData(fd);
    expect(f.sku).toBe('ABC-1');
    expect(f.status).toBe('ACTIVE');
    expect(f.translations.ro.name).toBe('Rucsac');
    expect(f.translations.hu.name).toBe('Hátizsák');
    expect(f.translations.en.name).toBe('');
    expect(f.categoryIds).toEqual(['c1', 'c2']);
    expect(f.packaging).toEqual([
      { material: 'pe', grams: '5' },
      { material: 'carton', grams: '120' },
    ]);
    expect(f.attributes.a1?.optionIds).toEqual(['o1', 'o2']);
    expect(f.attributes.a2?.text).toBe('nylon');
  });

  it('ignores files and unknown fields', () => {
    const fd = new FormData();
    fd.set('sku', new File(['x'], 'x.txt'));
    fd.set('evil.__proto__.x', '1');
    const f = parseProductFormData(fd);
    expect(f.sku).toBe('');
  });

  it('cannot be used for prototype pollution through attribute ids', () => {
    const fd = new FormData();
    fd.set('attr.__proto__.text', 'x');
    fd.set('attr.constructor.text', 'x');
    const f = parseProductFormData(fd);
    expect(Object.keys(f.attributes)).toEqual(['constructor']);
    expect(({} as Record<string, unknown>).text).toBeUndefined();
    expect(Object.getPrototypeOf(f.attributes)).toBe(Object.prototype);
    expect((Object.prototype as Record<string, unknown>).text).toBeUndefined();
  });
});
