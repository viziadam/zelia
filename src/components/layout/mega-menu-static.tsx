import { useTranslations } from 'next-intl';
import type { CategoryNode } from '@/data/categories';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { CategoryLink } from './category-link';

export const navLink =
  'inline-flex h-11 items-center px-3 text-body-sm font-medium hover:underline underline-offset-8 decoration-2';

/**
 * The desktop navigation as plain links: what the server renders (crawlers, no-JS, first paint) and what
 * stays on screen until the interactive mega menu has loaded. On a phone it is never replaced.
 */
export function MegaMenuStatic({ tree }: { tree: CategoryNode[] }) {
  const t = useTranslations('nav');
  return (
    <div className="relative hidden lg:block">
      <nav aria-label={t('main')} className="flex items-center">
        {tree.map((node) => (
          <div key={node.key} className="flex items-center">
            <CategoryLink node={node} className={navLink} />
            {node.children.length ? (
              <span aria-hidden className="-ml-2 inline-block size-8" />
            ) : null}
          </div>
        ))}
        <Link href="/promotions" className={cn(navLink, 'text-accent-clay')}>
          {t('promotions')}
        </Link>
      </nav>
    </div>
  );
}
