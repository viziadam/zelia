import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { GoogleCard } from '@/components/admin/integrations/google-card';
import { InvoicingCard } from '@/components/admin/integrations/invoicing-card';
import { SupplierCard } from '@/components/admin/integrations/supplier-card';
import { getIntegrationsView } from '@/server/admin/integrations';
import { getGoogleView } from '@/server/admin/google';
import { getInvoicingView } from '@/server/admin/invoicing';
import { requireAdmin } from '@/server/admin-guard';

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ google?: string }>;
}) {
  const me = await requireAdmin({ area: 'integrations' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const [view, invoicing, google] = await Promise.all([
    getIntegrationsView(),
    getInvoicingView(),
    getGoogleView(),
  ]);
  const flash = (await searchParams).google;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('integrations.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('integrations.intro')}</p>
      <SupplierCard view={view} />
      <InvoicingCard view={invoicing} />
      <GoogleCard
        view={google}
        flash={
          flash &&
          ['connected', 'denied', 'state', 'no_client', 'exchange', 'no_refresh'].includes(flash)
            ? flash
            : undefined
        }
      />
    </div>
  );
}
