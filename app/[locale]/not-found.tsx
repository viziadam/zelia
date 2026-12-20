import { headers } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { buttonClasses } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { logNotFound } from '@/server/seo/not-found-log';

export default async function NotFound() {
  const t = await getTranslations('notFound');
  // The proxy hands over the requested address; the admin's 404 list is built from it (S5.3).
  const h = await headers();
  const path = h.get('x-pathname');
  if (path) await logNotFound(path, h.get('referer'));
  return (
    <section className="container-shop flex flex-col items-start gap-4 py-24">
      <h1>{t('title')}</h1>
      <p className="text-body-lg text-text-muted">{t('text')}</p>
      <Link href="/" className={buttonClasses({ size: 'lg' })}>
        {t('cta')}
      </Link>
    </section>
  );
}
