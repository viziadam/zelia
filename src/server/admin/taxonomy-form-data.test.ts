import { describe, expect, it } from 'vitest';
import { parseAttributeFormData, parseCategoryFormData } from './taxonomy-form-data';

describe('parseCategoryFormData', () => {
  it('reads checkboxes, translations and the attribute set', () => {
    const fd = new FormData();
    fd.set('key', 'bags');
    fd.set('enabled', 'on');
    fd.set('tr.ro.name', 'Genți');
    fd.set('tr.hu.slug', 'taskak');
    fd.append('attributeIds', 'a1');
    fd.append('attributeIds', 'a2');
    const f = parseCategoryFormData(fd);
    expect(f).toMatchObject({
      key: 'bags',
      enabled: true,
      showInMenu: false,
      attributeIds: ['a1', 'a2'],
    });
    expect(f.translations.ro.name).toBe('Genți');
    expect(f.translations.hu.slug).toBe('taskak');
  });
});

describe('parseAttributeFormData', () => {
  it('reads option rows in row order and ignores files', () => {
    const fd = new FormData();
    fd.set('key', 'color');
    fd.set('type', 'COLOR');
    fd.set('names.ro', 'Culoare');
    fd.set('opt.2.key', 'blue');
    fd.set('opt.2.colorHex', '#0000ff');
    fd.set('opt.2.name_ro', 'Albastru');
    fd.set('opt.0.id', 'o1');
    fd.set('opt.0.key', 'red');
    fd.set('opt.0.name_hu', 'Piros');
    fd.set('opt.1.key', new File(['x'], 'x'));
    const f = parseAttributeFormData(fd);
    expect(f.type).toBe('COLOR');
    expect(f.filterable).toBe(false);
    expect(f.options.map((o) => o.key)).toEqual(['red', '', 'blue']);
    expect(f.options[0]).toMatchObject({ id: 'o1', names: { hu: 'Piros' } });
    expect(f.options[2]).toMatchObject({ colorHex: '#0000ff', names: { ro: 'Albastru' } });
  });
});
