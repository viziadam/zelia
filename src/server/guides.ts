import { sanitizePageHtml } from '@/domain/legal';
import {
  AIRLINE_PAGES_KEY,
  airlinePageSlug,
  buildAirlinePages,
  fittingProducts,
  largestLimit,
  type AirlinePage,
} from '@/domain/airline-pages';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { getCardLabels } from '@/server/catalog/actions';
import { descendantIds, getCategoryTree } from '@/server/catalog/categories';
import { loadCards } from '@/server/catalog/listing';
import { prisma } from '@/server/db';
import type { ProductCardData } from '@/components/shop/product-card';

/** Airline pages are off until the owner has checked the airline sizes and switched them on. */
export async function airlinePagesEnabled(): Promise<boolean> {
  const row = await prisma.setting.findUnique({ where: { key: AIRLINE_PAGES_KEY } });
  return row?.value === true;
}

export type GuideView = {
  id: string;
  title: string;
  excerpt: string | null;
  /** Sanitised, safe to render. */
  bodyHtml: string;
  seoTitle: string | null;
  seoDescription: string | null;
  author: string | null;
  coverImageUrl: string | null;
  publishedAt: Date;
  updatedAt: Date;
  /** Slug per language; null where the guide has no translation. */
  slugs: Record<AppLocale, string | null>;
  relatedProductIds: string[];
  relatedCategoryIds: string[];
};

/** A published guide by its slug in this language; guides never fall back to another language. */
export async function getGuide(locale: AppLocale, slug: string): Promise<GuideView | null> {
  const row = await prisma.guideTranslation.findUnique({
    where: { locale_slug: { locale, slug } },
    include: { guide: { include: { translations: { select: { locale: true, slug: true } } } } },
  });
  if (!row || !row.guide.published) return null;
  const g = row.guide;
  return {
    id: g.id,
    title: row.title,
    excerpt: row.excerpt,
    bodyHtml: sanitizePageHtml(row.body),
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    author: g.author,
    coverImageUrl: g.coverImageUrl,
    publishedAt: g.publishedAt ?? g.createdAt,
    updatedAt: g.updatedAt,
    slugs: Object.fromEntries(
      LOCALES.map((l) => [l, g.translations.find((t) => t.locale === l)?.slug ?? null]),
    ) as Record<AppLocale, string | null>,
    relatedProductIds: g.relatedProductIds,
    relatedCategoryIds: g.relatedCategoryIds,
  };
}

export type GuideSummary = {
  slug: string;
  title: string;
  excerpt: string | null;
  publishedAt: Date;
};

/** Published guides that exist in this language, newest first. */
export async function listGuides(locale: AppLocale): Promise<GuideSummary[]> {
  const rows = await prisma.guideTranslation.findMany({
    where: { locale, guide: { published: true } },
    select: {
      slug: true,
      title: true,
      excerpt: true,
      guide: { select: { publishedAt: true, createdAt: true } },
    },
  });
  return rows
    .map((r) => ({
      slug: r.slug,
      title: r.title,
      excerpt: r.excerpt,
      publishedAt: r.guide.publishedAt ?? r.guide.createdAt,
    }))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
}

/** The related products of a guide as cards, in the chosen order; archived or missing ones are skipped. */
export async function getGuideProducts(
  ids: string[],
  locale: AppLocale,
): Promise<ProductCardData[]> {
  if (!ids.length) return [];
  const active = await prisma.product.findMany({
    where: { id: { in: ids }, status: 'ACTIVE' },
    select: { id: true },
  });
  const ok = new Set(active.map((p) => p.id));
  const keep = ids.filter((id) => ok.has(id)).slice(0, 8);
  const cards = await loadCards(keep, locale, await getCardLabels(locale));
  return keep.flatMap((id) => cards.filter((c) => c.id === id));
}

// ───────────── Airline pages ─────────────

export async function listAirlinePages(): Promise<AirlinePage[]> {
  if (!(await airlinePagesEnabled())) return [];
  return buildAirlinePages(await prisma.airlineCabinSize.findMany());
}

export type AirlinePageView = {
  page: AirlinePage;
  /** Cabin-class suitcases that fit the airline's largest allowance. */
  suitcases: ProductCardData[];
  slugs: Record<AppLocale, string>;
};

export async function getAirlinePage(
  locale: AppLocale,
  airlineSlug: string,
): Promise<AirlinePageView | null> {
  const page = (await listAirlinePages()).find((p) => p.slug === airlineSlug);
  if (!page) return null;
  const limit = largestLimit(page.sizes);
  const tree = await getCategoryTree('ro');
  const suitcases = findByKey(tree, 'suitcases');
  let cards: ProductCardData[] = [];
  if (suitcases && limit) {
    const rows = await prisma.product.findMany({
      where: {
        status: 'ACTIVE',
        categories: { some: { categoryId: { in: descendantIds(suitcases) } } },
        heightCm: { not: null },
        widthCm: { not: null },
        depthCm: { not: null },
      },
      select: {
        id: true,
        heightCm: true,
        widthCm: true,
        depthCm: true,
        weightKg: true,
        variantGroupId: true,
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
    });
    // One card per variant group (colours of the same suitcase are one card).
    const seen = new Set<string>();
    const ids = fittingProducts(rows, limit)
      .filter((r) => {
        const key = r.variantGroupId ?? r.id;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 8)
      .map((r) => r.id);
    const loaded = await loadCards(ids, locale, await getCardLabels(locale));
    cards = ids.flatMap((id) => loaded.filter((c) => c.id === id));
  }
  return {
    page,
    suitcases: cards,
    slugs: Object.fromEntries(LOCALES.map((l) => [l, airlinePageSlug(l, page.slug)])) as Record<
      AppLocale,
      string
    >,
  };
}

function findByKey<T extends { key: string; children: T[] }>(nodes: T[], key: string): T | null {
  for (const n of nodes) {
    if (n.key === key) return n;
    const deeper = findByKey(n.children, key);
    if (deeper) return deeper;
  }
  return null;
}
