import { getTranslations } from 'next-intl/server';
import { buttonClasses } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

export default async function NotFound() {
  const t = await getTranslations('notFound');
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
