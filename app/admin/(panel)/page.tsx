import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import Link from 'next/link';
import { requireAdmin } from '@/server/admin-guard';
import { countFailedForwards } from '@/server/suppliers/forward';

export default async function DashboardPage() {
  const me = await requireAdmin({ area: 'dashboard' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const failedForwards = await countFailedForwards();
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-h3">{t('dashboard.title')}</h1>
      <p className="text-body-lg">{t('dashboard.welcome', { name: me.name })}</p>
      <p className="text-text-muted">{t('dashboard.intro')}</p>
      {failedForwards > 0 ? (
        <p
          role="alert"
          className="rounded-md bg-accent-clay-soft px-3 py-2 text-body-sm text-accent-clay-text"
          data-testid="dashboard-failed-forwards"
        >
          {t('dashboard.failedForwards', { count: failedForwards })}{' '}
          <Link href="/admin/orders?status=CONFIRMED" className="underline underline-offset-2">
            {t('dashboard.openOrders')}
          </Link>
        </p>
      ) : null}
      <p className="text-body-sm text-text-muted">
        {t('dashboard.role', { role: t(`common.role.${me.role}`) })}
      </p>
    </div>
  );
}
