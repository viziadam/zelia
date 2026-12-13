import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { getAdminLocale } from '@/server/admin-guard';

export default async function Forbidden() {
  const locale = await getAdminLocale();
  const t = createTranslator(locale, await loadAdminMessages(locale));
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-start justify-center gap-3 px-6">
      <h1 className="text-h2">{t('forbidden.title')}</h1>
      <p className="text-text-muted">{t('forbidden.text')}</p>
      <Link href="/admin" className={buttonClasses()}>
        {t('forbidden.back')}
      </Link>
    </main>
  );
}
