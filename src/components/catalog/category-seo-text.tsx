import { getTranslations } from 'next-intl/server';
import { paragraphs } from '@/domain/internal-links';

/** Long SEO text below the list, collapsed by default; the text stays in the HTML for crawlers. */
export async function CategorySeoText({ text, title }: { text: string | null; title: string }) {
  const parts = paragraphs(text);
  if (parts.length === 0) return null;
  const t = await getTranslations('catalog');
  return (
    <details className="group rounded-lg border border-border-subtle bg-surface-sand px-4 py-3">
      <summary className="cursor-pointer text-body font-semibold">
        {t('aboutCategory', { name: title })}
      </summary>
      <div className="mt-3 flex flex-col gap-3 text-body-sm text-text-muted">
        {parts.map((p, i) => (
          <p key={i} className="whitespace-pre-line">
            {p}
          </p>
        ))}
      </div>
    </details>
  );
}
