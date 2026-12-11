import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { SupplierCard } from '@/components/admin/integrations/supplier-card';
import { getIntegrationsView } from '@/server/admin/integrations';
import { requireAdmin } from '@/server/admin-guard';

export default async function IntegrationsPage() {
  const me = await requireAdmin({ area: 'integrations' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const view = await getIntegrationsView();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('integrations.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('integrations.intro')}</p>
      <SupplierCard view={view} />
    </div>
  );
}
