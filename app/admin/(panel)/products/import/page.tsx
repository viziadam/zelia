import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { ImportWizard } from '@/components/admin/products/import-wizard';
import { requireAdmin } from '@/server/admin-guard';

export default async function ImportProductsPage() {
  const me = await requireAdmin({ area: 'products' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  return (
    <div className="flex flex-col gap-4">
      <header>
        <Link
          href="/admin/products"
          className="text-body-sm text-text-muted underline-offset-2 hover:underline"
        >
          ← {t('products.import.back')}
        </Link>
        <h1 className="text-h3">{t('products.import.title')}</h1>
      </header>
      <ImportWizard />
    </div>
  );
}
