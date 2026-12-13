import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { TopbarManager } from '@/components/admin/homepage/topbar-manager';
import { buttonClasses } from '@/components/ui/button';
import { listTopbar } from '@/server/admin/homepage';
import { requireAdmin } from '@/server/admin-guard';

export default async function TopbarPage() {
  const me = await requireAdmin({ area: 'marketing' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listTopbar();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{t('homepage.topbar.title')}</h1>
        <Link href="/admin/homepage" className={buttonClasses({ variant: 'secondary' })}>
          {t('homepage.back')}
        </Link>
      </div>
      <p className="text-body-sm text-text-muted">{t('homepage.topbar.intro')}</p>
      <TopbarManager rows={rows} />
    </div>
  );
}
