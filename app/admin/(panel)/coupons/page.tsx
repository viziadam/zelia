import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { CouponList } from '@/components/admin/coupons/coupon-list';
import { buttonClasses } from '@/components/ui/button';
import { listCoupons } from '@/server/admin/coupons';
import { requireAdmin } from '@/server/admin-guard';

export default async function CouponsPage() {
  const me = await requireAdmin({ area: 'marketing' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listCoupons();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{t('coupons.title')}</h1>
        <Link href="/admin/coupons/new" className={buttonClasses({})}>
          {t('coupons.new')}
        </Link>
      </div>
      <p className="text-body-sm text-text-muted">{t('coupons.intro')}</p>
      <CouponList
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
