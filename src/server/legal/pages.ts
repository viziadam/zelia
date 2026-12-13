import { sanitizePageHtml } from '@/domain/legal';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';

export type StaticPage = {
  key: string;
  title: string;
  /** Already sanitised: safe to render. */
  bodyHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
  /** The slug of the same page in every language, for the language switcher. */
  slugs: Record<AppLocale, string>;
};

/** A published static page by its (translated) slug; null when unknown, unpublished or in another language. */
export async function getStaticPage(locale: AppLocale, slug: string): Promise<StaticPage | null> {
  const row = await prisma.pageTranslation.findUnique({
    where: { locale_slug: { locale, slug } },
    include: { page: { include: { translations: true } } },
  });
  if (!row || !row.page.published) return null;
  const slugs = Object.fromEntries(
    LOCALES.map((l) => [l, row.page.translations.find((t) => t.locale === l)?.slug ?? slug]),
  ) as Record<AppLocale, string>;
  return {
    key: row.page.key,
    title: row.title,
    bodyHtml: sanitizePageHtml(row.body),
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    slugs,
  };
}
