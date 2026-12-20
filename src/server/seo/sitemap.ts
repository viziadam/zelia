import {
  hreflangLanguages,
  isTranslated,
  sitemapIndexXml,
  sitemapUrlsetXml,
  type SitemapEntry,
} from '@/domain/seo';
import { localizedPath } from '@/i18n/paths';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { airlinePageSlug } from '@/domain/airline-pages';
import { prisma } from '@/server/db';
import { listAirlinePages } from '@/server/guides';
import { loadCategoryPaths } from '@/server/seo/paths';
import { getStoreInfo } from '@/server/store-settings';

type Paths = Partial<Record<AppLocale, string>>;

const homePath = (l: AppLocale) => localizedPath(l, '/');
const productPath = (l: AppLocale, slug: string) => localizedPath(l, '/p/[slug]', { slug });
const guidesPath = (l: AppLocale) => localizedPath(l, '/guides');
const guidePath = (l: AppLocale, slug: string) => localizedPath(l, '/guides/[slug]', { slug });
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

  // The home page shows the newest products, so it changes when the newest product does.
  const newestProduct = await prisma.product.aggregate({
    where: { status: 'ACTIVE' },
    _max: { updatedAt: true },
  });
  add(
    entry(
      Object.fromEntries(LOCALES.map((l) => [l, homePath(l)])) as Paths,
      newestProduct._max.updatedAt ?? undefined,
    ),
  );

  // Categories (enabled, every ancestor enabled). Their lastmod is the newest change among their products.
  const catPaths = await loadCategoryPaths();
  const catUpdated = new Map<string, Date>();
  for (const r of await prisma.$queryRaw<{ categoryId: string; updatedAt: Date }[]>`
    SELECT pc."categoryId" AS "categoryId", MAX(p."updatedAt") AS "updatedAt"
    FROM "ProductCategory" pc JOIN "Product" p ON p.id = pc."productId"
    WHERE p.status = 'ACTIVE' GROUP BY pc."categoryId"`) {
    catUpdated.set(r.categoryId, r.updatedAt);
  }
  // A parent category lists its subcategories' products too: it changed when any descendant did.
  const parents = new Map(
    (await prisma.category.findMany({ select: { id: true, parentId: true } })).map((c) => [
      c.id,
      c.parentId,
    ]),
  );
  for (const [id, mod] of [...catUpdated]) {
    for (let up = parents.get(id); up; up = parents.get(up)) {
      const cur = catUpdated.get(up);
      if (!cur || cur < mod) catUpdated.set(up, mod);
    }
  }
  for (const [id, paths] of catPaths) {
    const mod = catUpdated.get(id);
    // A category always exists in Romanian; the others only when translated.
    if (paths.ro) add(entry(paths, mod));
  }

  // Products
  const products = await prisma.product.findMany({
    where: { status: 'ACTIVE' },
    select: {
      updatedAt: true,
      translations: true,
      images: {
        orderBy: { position: 'asc' },
        take: 10,
        select: { url: true, translations: { select: { locale: true, alt: true } } },
      },
    },
    orderBy: { sku: 'asc' },
  });
  for (const p of products) {
    const paths: Paths = {};
    for (const l of LOCALES) {
      const t = p.translations.find((x) => x.locale === l);
      if (isTranslated(t)) paths[l] = productPath(l, t!.slug);
    }
    const e = paths.ro ? entry(paths, p.updatedAt) : null;
    if (e) {
      const images = p.images.map((i) => ({
        loc: i.url.startsWith('http') ? i.url : abs(i.url),
        title:
          i.translations.find((t) => t.locale === locale)?.alt?.trim() ||
          i.translations.find((t) => t.locale === 'ro')?.alt?.trim() ||
          undefined,
      }));
      if (images.length) e.images = images;
      add(e);
    }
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

  // Guides: each language lists the guides that exist in it. The index appears once something is published.
  const guides = await prisma.guide.findMany({
    where: { published: true },
    select: { updatedAt: true, translations: { select: { locale: true, slug: true } } },
    orderBy: { publishedAt: 'desc' },
  });
  const airlines = await listAirlinePages();
  if (guides.length > 0 || airlines.length > 0) {
    const newest = guides.reduce<Date | undefined>(
      (m, g) => (!m || g.updatedAt > m ? g.updatedAt : m),
      undefined,
    );
    add(entry(Object.fromEntries(LOCALES.map((l) => [l, guidesPath(l)])) as Paths, newest));
  }
  for (const g of guides) {
    const paths: Paths = {};
    for (const l of LOCALES) {
      const t = g.translations.find((x) => x.locale === l);
      if (t) paths[l] = guidePath(l, t.slug);
    }
    add(entry(paths, g.updatedAt));
  }
  for (const a of airlines) {
    const paths = Object.fromEntries(
      LOCALES.map((l) => [l, guidePath(l, airlinePageSlug(l, a.slug))]),
    ) as Paths;
    add(entry(paths, a.updatedAt));
  }
  return out;
}

export async function sitemapXml(locale: AppLocale): Promise<string> {
  return sitemapUrlsetXml(await sitemapEntries(locale));
}
