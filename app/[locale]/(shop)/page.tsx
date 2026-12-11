import { setRequestLocale, getTranslations } from 'next-intl/server';

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('home');
  return (
    <section className="container-shop py-16 md:py-24">
      <p className="text-eyebrow text-text-muted">{t('eyebrow')}</p>
      <h1 className="mt-3 max-w-3xl text-display-xl">{t('title')}</h1>
      <p className="mt-4 max-w-xl text-body-lg text-text-muted">{t('text')}</p>
    </section>
  );
}
