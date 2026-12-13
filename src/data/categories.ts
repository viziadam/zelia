import type { AppLocale } from '@/i18n/routing';

/**
 * Initial category tree (SPEC 3.2). Used by the storefront menu until categories come from the
 * database, and by the seed. Admin edits override it later.
 */
export type CategorySeed = {
  key: string;
  parent: string | null;
  names: Record<AppLocale, string>;
  slugs: Record<AppLocale, string>;
  enabled: boolean;
  sourcePath?: string;
};

const c = (
  key: string,
  parent: string | null,
  ro: [string, string],
  hu: [string, string],
  en: [string, string],
  sourcePath?: string,
  enabled = true,
): CategorySeed => ({
  key,
  parent,
  names: { ro: ro[0], hu: hu[0], en: en[0] },
  slugs: { ro: ro[1], hu: hu[1], en: en[1] },
  enabled,
  sourcePath,
});

export const CATEGORY_SEED: CategorySeed[] = [
  c('bags', null, ['Genți', 'genti'], ['Táskák', 'taskak'], ['Bags', 'bags'], '/taska'),
  c(
    'shoulder-bags',
    'bags',
    ['Genți de umăr', 'genti-de-umar'],
    ['Női válltáska', 'valltaskak'],
    ['Shoulder bags', 'shoulder-bags'],
    '/taska/noi-valltaska',
  ),
  c(
    'crossbody-bags',
    'bags',
    ['Genți crossbody', 'genti-crossbody'],
    ['Női oldaltáska', 'oldaltaskak'],
    ['Crossbody bags', 'crossbody-bags'],
    '/taska/noi-oldaltaska',
  ),
  c(
    'handbags',
    'bags',
    ['Genți de mână', 'genti-de-mana'],
    ['Női kézitáska', 'kezitaskak'],
    ['Handbags', 'handbags'],
    '/taska/noi-kezitaska',
  ),
  c(
    'evening-bags',
    'bags',
    ['Genți de ocazie', 'genti-de-ocazie'],
    ['Női alkalmi táska', 'alkalmi-taskak'],
    ['Evening bags', 'evening-bags'],
    '/taska/noi-alkalmi-taska',
  ),
  c(
    'womens-backpacks',
    'bags',
    ['Rucsacuri damă', 'rucsacuri-dama'],
    ['Női hátizsák', 'noi-hatizsakok'],
    ["Women's backpacks", 'womens-backpacks'],
    '/taska/noi-hatizsak',
  ),
  c(
    'laptop-bags',
    'bags',
    ['Genți laptop', 'genti-laptop'],
    ['Női laptoptáska', 'laptoptaskak'],
    ['Laptop bags', 'laptop-bags'],
    '/taska/noi-laptop-taska',
  ),
  c(
    'mens-bags',
    'bags',
    ['Genți bărbați', 'genti-barbati'],
    ['Férfi táskák', 'ferfi-taskak'],
    ["Men's bags", 'mens-bags'],
    '/ferfi',
    false,
  ),
  c(
    'travel',
    null,
    ['Călătorie', 'calatorie'],
    ['Utazás', 'utazas'],
    ['Travel', 'travel'],
    '/travel-479',
  ),
  c(
    'suitcases',
    'travel',
    ['Trolere', 'trolere'],
    ['Bőrönd', 'borondok'],
    ['Suitcases', 'suitcases'],
    '/travel-479/borond-472',
  ),
  c(
    'luggage-sets',
    'suitcases',
    ['Seturi trolere', 'seturi-trolere'],
    ['Bőrönd szettek', 'borond-szettek'],
    ['Luggage sets', 'luggage-sets'],
  ),
  c(
    'cabin-luggage',
    'suitcases',
    ['Bagaj de cabină', 'bagaj-de-cabina'],
    ['Kézipoggyász', 'kezipoggyasz'],
    ['Cabin luggage', 'cabin-luggage'],
  ),
  c(
    'medium-size',
    'suitcases',
    ['Mărime medie', 'marime-medie'],
    ['Közepes méret', 'kozepes-meret'],
    ['Medium size', 'medium-size'],
  ),
  c(
    'large-size',
    'suitcases',
    ['Mărime mare', 'marime-mare'],
    ['Nagy méret', 'nagy-meret'],
    ['Large size', 'large-size'],
  ),
  c(
    'backpacks',
    'travel',
    ['Rucsacuri', 'rucsacuri'],
    ['Hátizsák', 'hatizsakok'],
    ['Backpacks', 'backpacks'],
    '/travel-479/hatizsak-463',
  ),
  c(
    'toiletry-bags',
    'travel',
    ['Genți cosmetice', 'genti-cosmetice'],
    ['Kozmetikai táska', 'kozmetikai-taskak'],
    ['Toiletry bags', 'toiletry-bags'],
    '/travel-479/kozmetikai-taska-632',
  ),
  c(
    'sports-bags',
    'travel',
    ['Genți sport', 'genti-sport'],
    ['Sporttáska', 'sporttaskak'],
    ['Sports bags', 'sports-bags'],
    '/travel-479/sporttaska-466',
  ),
];

export type CategoryNode = {
  key: string;
  name: string;
  slug: string;
  /** Slug path from the root, in the same locale (e.g. ['calatorie','trolere']). */
  path: string[];
  children: CategoryNode[];
};

/** Builds the enabled category tree for a locale (names/slugs fall back to Romanian when empty). */
export function buildCategoryTree(
  locale: AppLocale,
  seed: CategorySeed[] = CATEGORY_SEED,
): CategoryNode[] {
  const build = (parent: string | null, parentPath: string[]): CategoryNode[] =>
    seed
      .filter((x) => x.parent === parent && x.enabled)
      .map((x) => {
        const slug = x.slugs[locale] || x.slugs.ro;
        const path = [...parentPath, slug];
        return {
          key: x.key,
          name: x.names[locale] || x.names.ro,
          slug,
          path,
          children: build(x.key, path),
        };
      });
  return build(null, []);
}
