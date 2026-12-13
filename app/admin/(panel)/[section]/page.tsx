import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { SECTION_TO_ITEM } from '@/admin/nav';
import { requireAdmin } from '@/server/admin-guard';

// Generic stub for modules that are built in later slices. Real pages in their own folders take precedence.
export default async function SectionPlaceholder({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const item = SECTION_TO_ITEM.get(section);
  if (!item) notFound();
  const me = await requireAdmin({ area: item.area });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-h3">{t(`nav.${item.key}`)}</h1>
      <p className="text-h4">{t('placeholder.title')}</p>
      <p className="text-text-muted">{t('placeholder.text')}</p>
    </div>
  );
}
