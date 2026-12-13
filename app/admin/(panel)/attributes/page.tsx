import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AttributeTable } from '@/components/admin/attributes/attribute-table';
import { buttonClasses } from '@/components/ui';
import { listAttributes } from '@/server/admin/attributes';
import { requireAdmin } from '@/server/admin-guard';

export default async function AttributesPage() {
  const me = await requireAdmin({ area: 'attributes' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listAttributes();
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3">{t('attributes.title')}</h1>
          <p className="max-w-3xl text-body-sm text-text-muted">{t('attributes.intro')}</p>
        </div>
        <Link href="/admin/attributes/new" className={buttonClasses({})}>
          {t('attributes.new')}
        </Link>
      </header>
      <AttributeTable rows={rows} />
    </div>
  );
}
