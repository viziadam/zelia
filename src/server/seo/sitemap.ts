import {
  hreflangLanguages,
  isTranslated,
  sitemapIndexXml,
  sitemapUrlsetXml,
  type SitemapEntry,
} from '@/domain/seo';
import { localizedPath } from '@/i18n/paths';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { getStoreInfo } from '@/server/store-settings';

type Paths = Partial<Record<AppLocale, string>>;

const homePath = (l: AppLocale) => localizedPath(l, '/');
const productPath = (l: AppLocale, slug: string) => localizedPath(l, '/p/[slug]', { slug });
const categoryPath = (l: AppLocale, path: string[]) => localizedPath(l, '/[...path]', { path });
const pagePath = (l: AppLocale, slug: string) => localizedPath(l, '/pages/[slug]', { slug });

export function isSitemapFile(name: string): AppLocale | null {
  const m = /^(ro|hu|en)\.xml$/.exec(name);
  return m ? (m[1] as AppLocale) : null;
}

export async function sitemapIndex(): Promise<string> {
  const { siteUrl } = await getStoreInfo();
  return sitemapIndexXml(LOCALES.map((l) => `${siteUrl}/sitemaps/${l}.xml`));
}

/**
 * One sitemap per language (SPEC 3.3). Romanian lists everything; hu/en list only what has its own
 * translation, so the Romanian fallback text is never offered as a Hungarian or English page.
 */
export async function sitemapEntries(locale: AppLocale): Promise<SitemapEntry[]> {
  const { siteUrl } = await getStoreInfo();
  const abs = (p: string) => `${siteUrl}${p}`;
  const entry = (paths: Paths, lastmod?: Date): SitemapEntry | null => {
    const own = paths[locale];
    if (!own) return null;
    const langs = hreflangLanguages(paths);
    return {
      loc: abs(own),
      lastmod,
      alternates: Object.fromEntries(Object.entries(langs).map(([k, v]) => [k, abs(v)])),
    };
  };
  const out: SitemapEntry[] = [];
  const add = (e: SitemapEntry | null) => {
    if (e) out.push(e);
  };

  add(entry(Object.fromEntries(LOCALES.map((l) => [l, homePath(l)])) as Paths));

  // Categories (enabled, every ancestor enabled).
  const cats = await prisma.category.findMany({
    where: { enabled: true },
    select: {
      id: true,
      parentId: true,
      translations: { select: { locale: true, name: true, slug: true } },
    },
  });
  const byId = new Map(cats.map((c) => [c.id, c]));
  const slugChain = (id: string, l: AppLocale): string[] | null => {
    const c = byId.get(id);
    if (!c) return null; // disabled or missing ancestor
    const t = c.translations.find((x) => x.locale === l && x.name.trim() !== '');
    if (!t) return null;
    if (!c.parentId) return [t.slug];
    const up = slugChain(c.parentId, l);
    return up ? [...up, t.slug] : null;
  };
  for (const c of cats) {
    const paths: Paths = {};
    for (const l of LOCALES) {
      const chain = slugChain(c.id, l);
      if (chain) paths[l] = categoryPath(l, chain);
    }
    // A category always exists in Romanian; the others only when translated.
    if (paths.ro) add(entry(paths));
  }

  // Products
  const products = await prisma.product.findMany({
    where: { status: 'ACTIVE' },
    select: { updatedAt: true, translations: true },
    orderBy: { sku: 'asc' },
  });
  for (const p of products) {
    const paths: Paths = {};
    for (const l of LOCALES) {
      const t = p.translations.find((x) => x.locale === l);
      if (isTranslated(t)) paths[l] = productPath(l, t!.slug);
    }
    if (paths.ro) add(entry(paths, p.updatedAt));
  }

  // Static pages
  const pages = await prisma.page.findMany({
    where: { published: true },
    select: {
      updatedAt: true,
      translations: { select: { locale: true, slug: true, title: true, body: true } },
    },
    orderBy: { key: 'asc' },
  });
  for (const pg of pages) {
    const paths: Paths = {};
    for (const l of LOCALES) {
      const t = pg.translations.find((x) => x.locale === l);
      if (t && t.title.trim() !== '' && t.body.trim() !== '') paths[l] = pagePath(l, t.slug);
    }
    if (paths.ro) add(entry(paths, pg.updatedAt));
  }
  return out;
}

export async function sitemapXml(locale: AppLocale): Promise<string> {
  return sitemapUrlsetXml(await sitemapEntries(locale));
}
