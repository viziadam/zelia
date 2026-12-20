import { localizedPath } from '@/i18n/paths';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';

/**
 * The public path of every enabled category per language (the whole ancestor chain must be enabled and
 * translated in that language). Used by the sitemap and by the answer for removed products.
 */
export async function loadCategoryPaths(): Promise<
  Map<string, Partial<Record<AppLocale, string>>>
> {
  const cats = await prisma.category.findMany({
    where: { enabled: true },
    select: {
      id: true,
      parentId: true,
      translations: { select: { locale: true, name: true, slug: true } },
    },
  });
  const byId = new Map(cats.map((c) => [c.id, c]));
  const chain = (id: string, l: AppLocale): string[] | null => {
    const c = byId.get(id);
    if (!c) return null; // disabled or missing ancestor
    const t = c.translations.find((x) => x.locale === l && x.name.trim() !== '');
    if (!t) return null;
    if (!c.parentId) return [t.slug];
    const up = chain(c.parentId, l);
    return up ? [...up, t.slug] : null;
  };
  const out = new Map<string, Partial<Record<AppLocale, string>>>();
  for (const c of cats) {
    const paths: Partial<Record<AppLocale, string>> = {};
    for (const l of LOCALES) {
      const ch = chain(c.id, l);
      if (ch) paths[l] = localizedPath(l, '/[...path]', { path: ch });
    }
    out.set(c.id, paths);
  }
  return out;
}
