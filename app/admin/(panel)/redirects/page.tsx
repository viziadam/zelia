import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { RedirectsManager } from '@/components/admin/redirects/redirects-manager';
import { requireAdmin } from '@/server/admin-guard';
import { listRedirects } from '@/server/admin/redirects';

export default async function RedirectsPage() {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const rows = await listRedirects();
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-h3">{t('redirects.title')}</h1>
      <p className="text-body-sm text-text-muted">{t('redirects.intro')}</p>
      <RedirectsManager
        rows={rows.map((r) => ({
          id: r.id,
          fromPath: r.fromPath,
          toPath: r.toPath,
          statusCode: r.statusCode,
          hits: r.hits,
        }))}
      />
    </div>
  );
}
