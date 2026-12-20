import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { GuideEditor } from '@/components/admin/guides/guide-editor';
import { emptyGuideForm } from '@/domain/guides';
import { requireAdmin } from '@/server/admin-guard';
import { listCategoryRows } from '@/server/admin/categories';
import { categoryLabels } from '../../categories/labels';

export default async function NewGuidePage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const categories = categoryLabels(await listCategoryRows());
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/guides" className="text-primary underline underline-offset-2">
            {t('guides.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t('guides.newTitle')}</h1>
      </header>
      <GuideEditor id={null} initial={emptyGuideForm()} categories={categories} />
    </div>
  );
}
