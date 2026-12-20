import { cache } from 'react';
import { buildCategoryTree, type CategoryNode } from '@/data/categories';
import type { AppLocale } from '@/i18n/routing';
import { moreInCategory, resolveRelated } from '@/domain/internal-links';
import { prisma } from '@/server/db';

export type CategoryView = Omit<CategoryNode, 'children'> & {
  id: string;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  /** Collapsible SEO text below the list (S5.4). */
  bottomText: string | null;
  /** Search terms linked from the category page. */
  popularSearches: string[];
  /** Admin-chosen related category ids (resolve with the tree; stale ids are skipped). */
  relatedIds: string[];
  showInMenu: boolean;
  /** Slug path per locale, for hreflang alternates. */
  paths: Record<AppLocale, string[]>;
  /** True per locale when the category has its own (non-empty) translation, not just the Romanian fallback. */
  translated: Record<AppLocale, boolean>;
  children: CategoryView[];
};

type Row = {
  id: string;
  key: string;
  parentId: string | null;
  position: number;
  showInMenu: boolean;
  relatedCategoryIds: string[];
  translations: {
    locale: AppLocale;
    name: string;
    slug: string;
    description: string | null;
    seoTitle: string | null;
    seoDescription: string | null;
    categoryBottomText: string | null;
    popularSearches: string[];
  }[];
};

const LOCALES: AppLocale[] = ['ro', 'hu', 'en'];

/** Builds the tree from rows; a missing translation falls back to Romanian (SPEC 3.3). Pure, for tests. */
export function buildCategoryViews(rows: Row[], locale: AppLocale): CategoryView[] {
  const byParent = new Map<string | null, Row[]>();
  for (const r of rows) byParent.set(r.parentId, [...(byParent.get(r.parentId) ?? []), r]);
  const pick = (r: Row, l: AppLocale) =>
    r.translations.find((t) => t.locale === l) ?? r.translations.find((t) => t.locale === 'ro');

  const build = (
    parentId: string | null,
    parentPaths: Record<AppLocale, string[]>,
  ): CategoryView[] =>
    (byParent.get(parentId) ?? [])
      .sort((a, b) => a.position - b.position)
      .flatMap((r) => {
        const own = pick(r, locale);
        if (!own) return [];
        const paths = Object.fromEntries(
          LOCALES.map((l) => [l, [...parentPaths[l], pick(r, l)?.slug ?? own.slug]]),
        ) as Record<AppLocale, string[]>;
        return [
          {
            id: r.id,
            key: r.key,
            name: own.name,
            slug: own.slug,
            path: paths[locale],
            paths,
            translated: Object.fromEntries(
              LOCALES.map((l) => [
                l,
                r.translations.some((t) => t.locale === l && t.name.trim() !== ''),
              ]),
            ) as Record<AppLocale, boolean>,
            description: own.description,
            seoTitle: own.seoTitle,
            seoDescription: own.seoDescription,
            // The Romanian fallback applies to names and slugs; SEO texts are shown only in their own language.
            bottomText: r.translations.find((t) => t.locale === locale)?.categoryBottomText ?? null,
            popularSearches: r.translations.find((t) => t.locale === locale)?.popularSearches ?? [],
            relatedIds: r.relatedCategoryIds,
            showInMenu: r.showInMenu,
            children: build(r.id, paths),
          },
        ];
      });
  return build(null, { ro: [], hu: [], en: [] });
}

/** Enabled categories as a tree for a locale. One query per request. */
export const getCategoryTree = cache(async (locale: AppLocale): Promise<CategoryView[]> => {
  const rows = await prisma.category.findMany({
    where: { enabled: true },
    select: {
      id: true,
      key: true,
      parentId: true,
      position: true,
      showInMenu: true,
      relatedCategoryIds: true,
      translations: {
        select: {
          locale: true,
          name: true,
          slug: true,
          description: true,
          seoTitle: true,
          seoDescription: true,
          categoryBottomText: true,
          popularSearches: true,
        },
      },
    },
  });
  return buildCategoryViews(rows as Row[], locale);
});

/** Menu tree: only categories shown in the menu. Falls back to the built-in seed tree if the database is unreachable. */
export async function getMenuTree(locale: AppLocale): Promise<CategoryNode[]> {
  try {
    const prune = (nodes: CategoryView[]): CategoryNode[] =>
      nodes
        .filter((n) => n.showInMenu)
        .map((n) => ({
          key: n.key,
          name: n.name,
          slug: n.slug,
          path: n.path,
          children: prune(n.children),
        }));
    return prune(await getCategoryTree(locale));
  } catch {
    return buildCategoryTree(locale);
  }
}

export type ResolvedCategory = {
  category: CategoryView;
  /** Root → category, for the breadcrumb. */
  trail: CategoryView[];
};

/** Resolves a slug path (in the request locale) to a category, or null. Slugs of other locales do not match. */
export function resolveCategoryPath(tree: CategoryView[], path: string[]): ResolvedCategory | null {
  let level = tree;
  const trail: CategoryView[] = [];
  for (const segment of path) {
    const node = level.find((n) => n.slug === segment);
    if (!node) return null;
    trail.push(node);
    level = node.children;
  }
  const category = trail.at(-1);
  return category ? { category, trail } : null;
}

/** The category and every descendant id (products of subcategories show in the parent). */
export function descendantIds(category: CategoryView): string[] {
  return [category.id, ...category.children.flatMap(descendantIds)];
}

/** Root → category trail for a category key, or null. */
export function findTrailByKey(
  nodes: CategoryView[],
  key: string,
  trail: CategoryView[] = [],
): CategoryView[] | null {
  for (const n of nodes) {
    const here = [...trail, n];
    if (n.key === key) return here;
    const deeper = findTrailByKey(n.children, key, here);
    if (deeper) return deeper;
  }
  return null;
}

/** Root → category trail for a category id, or null (e.g. the category is disabled). */
export function findTrailById(
  nodes: CategoryView[],
  id: string,
  trail: CategoryView[] = [],
): CategoryView[] | null {
  for (const n of nodes) {
    const here = [...trail, n];
    if (n.id === id) return here;
    const deeper = findTrailById(n.children, id, here);
    if (deeper) return deeper;
  }
  return null;
}

/** Flat id → category map of a tree (for resolving related categories). */
export function categoryIndex(nodes: CategoryView[]): Map<string, CategoryView> {
  const map = new Map<string, CategoryView>();
  const walk = (list: CategoryView[]) => {
    for (const n of list) {
      map.set(n.id, n);
      walk(n.children);
    }
  };
  walk(nodes);
  return map;
}

/** Product page block "More in this category": related, sub- and sibling categories of the primary category. */
export async function getMoreInCategory(
  trail: CategoryView[],
  locale: AppLocale,
): Promise<CategoryView[]> {
  const primary = trail.at(-1);
  if (!primary) return [];
  const tree = await getCategoryTree(locale);
  return moreInCategory({
    selfId: primary.id,
    related: resolveRelated(primary.relatedIds, categoryIndex(tree), primary.id),
    children: primary.children,
    siblings: trail.at(-2)?.children ?? tree,
  });
}
