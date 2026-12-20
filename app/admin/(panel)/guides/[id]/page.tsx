import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { GuideEditor } from '@/components/admin/guides/guide-editor';
import { requireAdmin } from '@/server/admin-guard';
import { listCategoryRows } from '@/server/admin/categories';
import { getGuideForEdit } from '@/server/admin/guides';
import { categoryLabels } from '../../categories/labels';

export default async function EditGuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const { created } = await searchParams;
  const [guide, rows] = await Promise.all([getGuideForEdit(id), listCategoryRows()]);
  if (!guide) notFound();
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/guides" className="text-primary underline underline-offset-2">
            {t('guides.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t('guides.editTitle')}</h1>
        {created === '1' ? (
          <p role="status" className="text-body-sm text-success">
            {t('guides.created')}
          </p>
        ) : null}
      </header>
      <GuideEditor id={guide.id} initial={guide.form} categories={categoryLabels(rows)} />
    </div>
  );
}
