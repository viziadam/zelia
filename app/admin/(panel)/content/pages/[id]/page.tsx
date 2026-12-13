import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { PageEditor } from '@/components/admin/content/page-editor';
import { requireAdmin } from '@/server/admin-guard';
import { getPageForEdit } from '@/server/admin/content';

export default async function EditContentPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { id } = await params;
  const page = await getPageForEdit(id);
  if (!page) notFound();
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/content/pages" className="text-primary underline underline-offset-2">
            {t('content.hub.pages.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t(`content.pageKey.${page.key}`)}</h1>
      </header>
      <PageEditor id={page.id} published={page.published} locales={page.locales} />
    </div>
  );
}
