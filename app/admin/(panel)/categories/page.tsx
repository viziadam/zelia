import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { CategoryTree } from '@/components/admin/categories/category-tree';
import { buttonClasses } from '@/components/ui';
import { listCategoryRows } from '@/server/admin/categories';
import { requireAdmin } from '@/server/admin-guard';

export default async function CategoriesPage() {
  const me = await requireAdmin({ area: 'categories' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listCategoryRows();
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3">{t('categories.title')}</h1>
          <p className="max-w-3xl text-body-sm text-text-muted">{t('categories.intro')}</p>
        </div>
        <Link href="/admin/categories/new" className={buttonClasses({})}>
          {t('categories.new')}
        </Link>
      </header>
      <CategoryTree rows={rows} />
    </div>
  );
}
