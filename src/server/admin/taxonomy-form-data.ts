import { emptyAttributeForm, emptyOption, type AttributeFormInput } from '@/domain/attribute-form';
import { emptyCategoryForm, type CategoryFormInput } from '@/domain/category-form';
import { PRODUCT_LOCALES } from '@/domain/product-form';

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === 'string' ? v : '';
};

/** Category form: scalars, checkboxes (`enabled`, `showInMenu` = "on"), `tr.<locale>.<field>`, repeated `attributeIds`. */
export function parseCategoryFormData(fd: FormData): CategoryFormInput {
  const form = emptyCategoryForm();
  form.key = str(fd, 'key');
  form.parentId = str(fd, 'parentId');
  form.enabled = fd.get('enabled') === 'on';
  form.showInMenu = fd.get('showInMenu') === 'on';
  form.attributeIds = fd.getAll('attributeIds').filter((v): v is string => typeof v === 'string');
  form.relatedCategoryIds = fd
    .getAll('relatedCategoryIds')
    .filter((v): v is string => typeof v === 'string');
  for (const l of PRODUCT_LOCALES) {
    for (const field of Object.keys(
      form.translations[l],
    ) as (keyof typeof form.translations.ro)[]) {
      form.translations[l][field] = str(fd, `tr.${l}.${field}`);
    }
  }
  return form;
}

/** Attribute form: scalars, `names.<locale>`, option rows `opt.<n>.id|key|colorHex|name_<locale>` (n = row order). */
export function parseAttributeFormData(fd: FormData): AttributeFormInput {
  const form = emptyAttributeForm();
  form.key = str(fd, 'key');
  form.type = str(fd, 'type') as AttributeFormInput['type'];
  form.unit = str(fd, 'unit');
  form.filterable = fd.get('filterable') === 'on';
  form.isVariantAxis = fd.get('isVariantAxis') === 'on';
  for (const l of PRODUCT_LOCALES) form.names[l] = str(fd, `names.${l}`);
  const indexes = new Set<number>();
  for (const key of fd.keys()) {
    const m = /^opt\.(\d{1,3})\./.exec(key);
    if (m) indexes.add(Number(m[1]));
  }
  form.options = [...indexes]
    .sort((a, b) => a - b)
    .map((i) => {
      const o = emptyOption();
      o.id = str(fd, `opt.${i}.id`);
      o.key = str(fd, `opt.${i}.key`);
      o.colorHex = str(fd, `opt.${i}.colorHex`);
      for (const l of PRODUCT_LOCALES) o.names[l] = str(fd, `opt.${i}.name_${l}`);
      return o;
    });
  return form;
}
