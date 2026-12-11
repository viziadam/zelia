import { PRODUCT_LOCALES, type ProductLocale } from './product-form';

/** Admin attribute form (SPEC 5.4): type, per-language names, option list with swatches. */

export const ATTRIBUTE_TYPES = ['TEXT', 'NUMBER', 'SELECT', 'COLOR'] as const;
export type AttributeTypeValue = (typeof ATTRIBUTE_TYPES)[number];
export const MAX_OPTIONS = 100;

type Names = Record<ProductLocale, string>;
export type OptionInput = { id: string; key: string; colorHex: string; names: Names };

export type AttributeFormInput = {
  key: string;
  type: AttributeTypeValue;
  unit: string;
  filterable: boolean;
  isVariantAxis: boolean;
  names: Names;
  options: OptionInput[];
};

export type AttributeFormErrors = Record<string, 'required' | 'invalid' | 'too_long' | 'duplicate'>;

export type AttributeData = {
  key: string;
  type: AttributeTypeValue;
  unit: string | null;
  filterable: boolean;
  isVariantAxis: boolean;
  names: Record<ProductLocale, string | null>;
  options: {
    id: string | null;
    key: string;
    colorHex: string | null;
    names: Record<ProductLocale, string | null>;
  }[];
};

export const emptyAttributeForm = (): AttributeFormInput => ({
  key: '',
  type: 'SELECT',
  unit: '',
  filterable: true,
  isVariantAxis: false,
  names: { ro: '', hu: '', en: '' },
  options: [],
});

export const emptyOption = (): OptionInput => ({
  id: '',
  key: '',
  colorHex: '',
  names: { ro: '', hu: '', en: '' },
});

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;

export function validateAttributeForm(input: AttributeFormInput): {
  errors: AttributeFormErrors;
  data: AttributeData | null;
} {
  const errors: AttributeFormErrors = {};
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const orNull = (v: string) => (v ? v : null);

  const key = s(input.key);
  if (!key) errors.key = 'required';
  else if (!KEY.test(key)) errors.key = 'invalid';
  const type = input.type;
  if (!(ATTRIBUTE_TYPES as readonly string[]).includes(type)) errors.type = 'invalid';

  const names = (src: Partial<Names> | undefined, path: string, requireRo: boolean) => {
    const out = {} as Record<ProductLocale, string | null>;
    for (const l of PRODUCT_LOCALES) {
      const v = s(src?.[l]);
      if (v.length > 80) errors[`${path}.${l}`] = 'too_long';
      if (!v && l === 'ro' && requireRo) errors[`${path}.ro`] = 'required';
      out[l] = orNull(v);
    }
    return out;
  };
  const attrNames = names(input.names, 'names', true);

  const unit = s(input.unit);
  if (unit.length > 12) errors.unit = 'too_long';

  const hasOptions = type === 'SELECT' || type === 'COLOR';
  const rows = hasOptions && Array.isArray(input.options) ? input.options : [];
  if (rows.length > MAX_OPTIONS) errors.options = 'too_long';
  const seen = new Set<string>();
  const options: AttributeData['options'] = rows.slice(0, MAX_OPTIONS).map((o, i) => {
    const okey = s(o.key);
    if (!KEY.test(okey)) errors[`options.${i}.key`] = 'invalid';
    else if (seen.has(okey)) errors[`options.${i}.key`] = 'invalid';
    seen.add(okey);
    const hex = s(o.colorHex);
    if (type === 'COLOR') {
      if (!hex) errors[`options.${i}.colorHex`] = 'required';
      else if (!HEX.test(hex)) errors[`options.${i}.colorHex`] = 'invalid';
    }
    return {
      id: orNull(s(o.id)),
      key: okey,
      colorHex: type === 'COLOR' && HEX.test(hex) ? hex.toLowerCase() : null,
      names: names(o.names, `options.${i}.names`, true),
    };
  });

  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors,
    data: {
      key,
      type,
      unit: type === 'NUMBER' ? orNull(unit) : null,
      filterable: Boolean(input.filterable),
      isVariantAxis: Boolean(input.isVariantAxis),
      names: attrNames,
      options,
    },
  };
}
