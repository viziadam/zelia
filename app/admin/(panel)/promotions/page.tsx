import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { PromotionList } from '@/components/admin/promotions/promotion-list';
import { buttonClasses } from '@/components/ui/button';
import { listPromotions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function PromotionsPage() {
  const me = await requireAdmin({ area: 'marketing' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listPromotions();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{t('promotions.title')}</h1>
        <Link href="/admin/promotions/new" className={buttonClasses({})}>
          {t('promotions.new')}
        </Link>
      </div>
      <p className="text-body-sm text-text-muted">{t('promotions.intro')}</p>
      <PromotionList
        locale={me.locale}
        rows={rows.map((r) => ({
          ...r,
          startsAt: r.startsAt.toISOString(),
          endsAt: r.endsAt ? r.endsAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
