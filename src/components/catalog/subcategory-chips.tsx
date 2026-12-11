import { getTranslations } from 'next-intl/server';
import { chipClasses } from '@/components/ui/chip';
import { categoryHref } from '@/components/layout/category-link';
import { Link } from '@/i18n/navigation';
import type { CategoryView } from '@/server/catalog/categories';

/**
 * Horizontally scrollable chips: "All" plus the subcategories of the current category. On a leaf the
 * siblings are offered instead, so the shopper can move sideways.
 */
export async function SubcategoryChips({
  category,
  parent,
}: {
  category: CategoryView;
  parent: CategoryView | null;
}) {
  const t = await getTranslations('catalog');
  const hasChildren = category.children.length > 0;
  const scope = hasChildren ? category : parent;
  if (!scope || scope.children.length === 0) return null;
  return (
    <nav aria-label={t('subcategories')}>
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        <li>
          <Link
            href={categoryHref(scope)}
            aria-current={category.id === scope.id ? 'page' : undefined}
            className={chipClasses(category.id === scope.id)}
          >
            {t('allSubcategories')}
          </Link>
        </li>
        {scope.children.map((c) => (
          <li key={c.key}>
            <Link
              href={categoryHref(c)}
              aria-current={c.id === category.id ? 'page' : undefined}
              className={chipClasses(c.id === category.id)}
            >
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
