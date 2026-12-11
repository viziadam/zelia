import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { requireAdmin } from '@/server/admin-guard';

export default async function DashboardPage() {
  const me = await requireAdmin({ area: 'dashboard' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-h3">{t('dashboard.title')}</h1>
      <p className="text-body-lg">{t('dashboard.welcome', { name: me.name })}</p>
      <p className="text-text-muted">{t('dashboard.intro')}</p>
      <p className="text-body-sm text-text-muted">
        {t('dashboard.role', { role: t(`common.role.${me.role}`) })}
      </p>
    </div>
  );
}
