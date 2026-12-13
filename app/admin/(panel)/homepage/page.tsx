import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { BlockList } from '@/components/admin/homepage/block-list';
import { buttonClasses } from '@/components/ui/button';
import { listBlocks } from '@/server/admin/homepage';
import { requireAdmin } from '@/server/admin-guard';

export default async function HomepageAdminPage() {
  const me = await requireAdmin({ area: 'marketing' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listBlocks();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{t('homepage.title')}</h1>
        <Link href="/admin/homepage/topbar" className={buttonClasses({ variant: 'secondary' })}>
          {t('homepage.topbar.title')}
        </Link>
      </div>
      <p className="text-body-sm text-text-muted">{t('homepage.intro')}</p>
      <BlockList
        locale={me.locale}
        rows={rows.map((r) => ({
          ...r,
          startsAt: r.startsAt ? r.startsAt.toISOString() : null,
          endsAt: r.endsAt ? r.endsAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
