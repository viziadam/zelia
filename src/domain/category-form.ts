import { slugify } from '@/lib/slug';
import { cleanPopularSearches } from './internal-links';
import { PRODUCT_LOCALES, type ProductLocale } from './product-form';

/** Admin category form (SPEC 5.3) and the rules for moving categories in the tree. */

export const MAX_CATEGORY_DEPTH = 3;

export type CategoryTranslationInput = {
  name: string;
  slug: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  /** Collapsible text below the list. */
  categoryBottomText: string;
  /** One search term per line. */
  popularSearches: string;
};

export type CategoryFormInput = {
  key: string;
  parentId: string;
  enabled: boolean;
  showInMenu: boolean;
  translations: Record<ProductLocale, CategoryTranslationInput>;
  /** Categories linked from this one ("Related categories"). */
  relatedCategoryIds: string[];
  /** Attribute set: the filters offered in this category (and its subcategories). */
  attributeIds: string[];
};

export type CategoryFormErrors = Record<string, 'required' | 'invalid' | 'too_long'>;

export type CategoryTranslationData = {
  name: string;
  slug: string;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  categoryBottomText: string | null;
  popularSearches: string[];
};

export type CategoryData = {
  key: string;
  parentId: string | null;
  enabled: boolean;
  showInMenu: boolean;
  translations: {
    ro: CategoryTranslationData;
    hu: CategoryTranslationData | null;
    en: CategoryTranslationData | null;
  };
  attributeIds: string[];
  relatedCategoryIds: string[];
};

export function emptyCategoryForm(): CategoryFormInput {
  const t = (): CategoryTranslationInput => ({
    name: '',
    slug: '',
    description: '',
    seoTitle: '',
    seoDescription: '',
    categoryBottomText: '',
    popularSearches: '',
  });
  return {
    key: '',
    parentId: '',
    enabled: true,
    showInMenu: true,
    translations: { ro: t(), hu: t(), en: t() },
    attributeIds: [],
    relatedCategoryIds: [],
  };
}

export function validateCategoryForm(input: CategoryFormInput): {
  errors: CategoryFormErrors;
  data: CategoryData | null;
} {
  const errors: CategoryFormErrors = {};
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const orNull = (v: string) => (v ? v : null);

  const key = s(input.key);
  if (!key) errors.key = 'required';
  else if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(key)) errors.key = 'invalid';

  const translation = (l: ProductLocale): CategoryTranslationData | null => {
    const x = input.translations?.[l];
    const name = s(x?.name);
    if (!name) {
      if (l === 'ro') errors['translations.ro.name'] = 'required';
      return null;
    }
    if (name.length > 120) errors[`translations.${l}.name`] = 'too_long';
    const slug = slugify(s(x?.slug) || name);
    if (!slug) errors[`translations.${l}.slug`] = 'invalid';
    const description = s(x?.description);
    if (description.length > 5000) errors[`translations.${l}.description`] = 'too_long';
    const bottom = s(x?.categoryBottomText);
    if (bottom.length > 20000) errors[`translations.${l}.categoryBottomText`] = 'too_long';
    return {
      name,
      slug,
      categoryBottomText: orNull(bottom),
      popularSearches: cleanPopularSearches(x?.popularSearches),
      description: orNull(description),
      seoTitle: orNull(s(x?.seoTitle).length <= 120 ? s(x?.seoTitle) : ''),
      seoDescription: orNull(s(x?.seoDescription).length <= 320 ? s(x?.seoDescription) : ''),
    };
  };
  const [ro, hu, en] = PRODUCT_LOCALES.map(translation);
  if (Object.keys(errors).length || !ro) return { errors, data: null };
  return {
    errors,
    data: {
      key,
      parentId: orNull(s(input.parentId)),
      enabled: Boolean(input.enabled),
      showInMenu: Boolean(input.showInMenu),
      translations: { ro, hu: hu ?? null, en: en ?? null },
      attributeIds: [
        ...new Set((input.attributeIds ?? []).filter((x) => typeof x === 'string' && x)),
      ],
      relatedCategoryIds: [
        ...new Set((input.relatedCategoryIds ?? []).filter((x) => typeof x === 'string' && x)),
      ],
    },
  };
}

export type TreeNode = { id: string; parentId: string | null };

const depthOf = (byId: Map<string, TreeNode>, id: string | null): number => {
  let d = 0;
  for (
    let cur = id ? byId.get(id) : undefined;
    cur;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  ) {
    d++;
    if (d > 50) break; // corrupt data guard
  }
  return d;
};

const subtreeHeight = (nodes: TreeNode[], id: string): number => {
  const kids = nodes.filter((n) => n.parentId === id);
  return 1 + Math.max(0, ...kids.map((k) => subtreeHeight(nodes, k.id)));
};

/** Whether `id` may become a child of `newParentId` (null = top level). */
export function canMove(
  nodes: TreeNode[],
  id: string,
  newParentId: string | null,
): 'ok' | 'cycle' | 'too_deep' | 'not_found' {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  if (!byId.has(id) || (newParentId && !byId.has(newParentId))) return 'not_found';
  for (
    let cur = newParentId ? byId.get(newParentId) : undefined;
    cur;
    cur = cur.parentId ? byId.get(cur.parentId) : undefined
  ) {
    if (cur.id === id) return 'cycle';
  }
  return depthOf(byId, newParentId) + subtreeHeight(nodes, id) > MAX_CATEGORY_DEPTH
    ? 'too_deep'
    : 'ok';
}

/** New order of a sibling list after placing `id` at `index` (it may come from another parent). */
export function reorderSiblings(siblingIds: string[], id: string, index: number): string[] {
  const rest = siblingIds.filter((x) => x !== id);
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}
