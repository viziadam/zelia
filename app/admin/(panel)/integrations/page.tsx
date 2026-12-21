import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { AnthropicCard } from '@/components/admin/integrations/anthropic-card';
import { BrevoCard } from '@/components/admin/integrations/brevo-card';
import { MetaCard } from '@/components/admin/integrations/meta-card';
import { GoogleCard } from '@/components/admin/integrations/google-card';
import { InvoicingCard } from '@/components/admin/integrations/invoicing-card';
import { SupplierCard } from '@/components/admin/integrations/supplier-card';
import { getIntegrationsView } from '@/server/admin/integrations';
import { getAiView } from '@/server/admin/ai';
import { getBrevoView } from '@/server/admin/brevo';
import { getMetaView } from '@/server/admin/meta';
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
  const [view, invoicing, google, ai, brevo, meta] = await Promise.all([
    getIntegrationsView(),
    getInvoicingView(),
    getGoogleView(),
    getAiView(),
    getBrevoView(),
    getMetaView(),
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
      <AnthropicCard view={ai} />
      <BrevoCard view={brevo} />
      <MetaCard view={meta} />
    </div>
  );
}
