import { describe, expect, it } from 'vitest';
import { emptyAttributeForm, validateAttributeForm } from './attribute-form';

const select = () => {
  const f = emptyAttributeForm();
  f.key = 'material';
  f.type = 'SELECT';
  f.names.ro = 'Material';
  f.options = [
    { id: '', key: 'nylon', colorHex: '', names: { ro: 'Nailon', hu: 'Nejlon', en: '' } },
    { id: 'o2', key: 'leather', colorHex: '', names: { ro: 'Piele', hu: '', en: 'Leather' } },
  ];
  return f;
};

describe('validateAttributeForm', () => {
  it('requires a key and a Romanian name', () => {
    const r = validateAttributeForm(emptyAttributeForm());
    expect(r.data).toBeNull();
    expect(r.errors).toMatchObject({ key: 'required', 'names.ro': 'required' });
  });
  it('accepts a select attribute with options; blank translations become null', () => {
    const r = validateAttributeForm(select());
    expect(r.errors).toEqual({});
    expect(r.data?.names).toEqual({ ro: 'Material', hu: null, en: null });
    expect(r.data?.options).toEqual([
      { id: null, key: 'nylon', colorHex: null, names: { ro: 'Nailon', hu: 'Nejlon', en: null } },
      { id: 'o2', key: 'leather', colorHex: null, names: { ro: 'Piele', hu: null, en: 'Leather' } },
    ]);
  });
  it('keeps a unit only for numbers and drops options for text and number attributes', () => {
    const n = select();
    n.type = 'NUMBER';
    n.unit = 'cm';
    expect(validateAttributeForm(n).data).toMatchObject({ unit: 'cm', options: [] });
    const s = select();
    s.unit = 'cm';
    expect(validateAttributeForm(s).data?.unit).toBeNull();
  });
  it('rejects duplicate or malformed option keys and missing option names', () => {
    const f = select();
    f.options[1]!.key = 'nylon';
    f.options.push({ id: '', key: 'Bad Key', colorHex: '', names: { ro: 'x', hu: '', en: '' } });
    f.options.push({ id: '', key: 'noname', colorHex: '', names: { ro: '', hu: '', en: '' } });
    expect(validateAttributeForm(f).errors).toMatchObject({
      'options.1.key': 'invalid',
      'options.2.key': 'invalid',
      'options.3.names.ro': 'required',
    });
  });
  it('requires a #rrggbb swatch for colour attributes', () => {
    const f = select();
    f.type = 'COLOR';
    expect(validateAttributeForm(f).errors).toMatchObject({
      'options.0.colorHex': 'required',
      'options.1.colorHex': 'required',
    });
    f.options[0]!.colorHex = '#112233';
    f.options[1]!.colorHex = 'red';
    const r = validateAttributeForm(f);
    expect(r.errors).toEqual({ 'options.1.colorHex': 'invalid' });
    f.options[1]!.colorHex = '#AABBCC';
    expect(validateAttributeForm(f).data?.options.map((o) => o.colorHex)).toEqual([
      '#112233',
      '#aabbcc',
    ]);
  });
  it('rejects an unknown type', () => {
    const f = select();
    f.type = 'BANANA' as never;
    expect(validateAttributeForm(f).errors.type).toBe('invalid');
  });
});
