import { loadCardRatings } from '@/server/reviews';
import { resolveSalePrices } from '@/server/promotions';
import { getLimitedStockThreshold } from '@/server/store-settings';
import { cache, type ComponentProps } from 'react';
import type { BadgeVariant } from '@/components/ui/badge';
import type { ProductCardData } from '@/components/shop/product-card';
import { cabinFit } from '@/domain/cabin';
import { buildListing, pageSlice, type ListingCandidate } from '@/domain/catalog-listing';
import { attributeParam, PAGE_SIZE, type CatalogQuery } from '@/domain/catalog-query';
import { discountPercent } from '@/domain/money';
import { availableQuantity, stockStatus } from '@/domain/stock';
import type { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { slugify } from '@/lib/slug';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';
import { descendantIds, findTrailByKey, getCategoryTree, type CategoryView } from './categories';

type Href = ComponentProps<typeof Link>['href'];

export type FilterAttribute = {
  id: string;
  key: string;
  /** URL parameter. */
  param: string;
  type: 'COLOR' | 'SELECT';
  name: string;
  options: { key: string; name: string; colorHex: string | null }[];
};

export type CabinAirline = { key: string; name: string };

export type Facets = {
  attributes: FilterAttribute[];
  brands: string[];
  /** Whole lei, rounded outward. Null when the category has no products. */
  price: { minLei: number; maxLei: number } | null;
  /** Only when the category carries dimensions (suitcases). */
  cabinAirlines: CabinAirline[];
};

const pickName = <T extends { locale: string; name: string }>(rows: T[], locale: AppLocale) =>
  (rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === 'ro'))?.name ?? '';

const productWhere = (categoryIds: string[]): Prisma.ProductWhereInput => ({
  status: 'ACTIVE',
  categories: { some: { categoryId: { in: categoryIds } } },
});

/** Filterable attributes of a category, inherited from its ancestors (SPEC 5.4). */
async function categoryAttributes(trail: CategoryView[]) {
  const rows = await prisma.categoryAttribute.findMany({
    where: { categoryId: { in: trail.map((c) => c.id) } },
    include: {
      attribute: { select: { id: true, key: true, type: true, filterable: true, position: true } },
    },
  });
  const seen = new Map<string, (typeof rows)[number]['attribute']>();
  for (const r of rows) seen.set(r.attribute.id, r.attribute);
  return [...seen.values()].sort((a, b) => a.position - b.position);
}

/** Filter definitions (parameter names) – needed before the URL can be parsed. */
export async function getFacets(
  category: CategoryView,
  trail: CategoryView[],
  locale: AppLocale,
): Promise<Facets> {
  const ids = descendantIds(category);
  const where = productWhere(ids);
  const attrs = await categoryAttributes(trail);
  const filterable = attrs.filter(
    (a) => a.filterable && (a.type === 'COLOR' || a.type === 'SELECT'),
  );

  const [options, attrNames, brandRows, priceAgg, airlines] = await Promise.all([
    prisma.attributeOption.findMany({
      where: {
        attributeId: { in: filterable.map((a) => a.id) },
        values: { some: { product: where } },
      },
      orderBy: { position: 'asc' },
      include: { translations: true },
    }),
    prisma.attributeTranslation.findMany({
      where: { attributeId: { in: filterable.map((a) => a.id) } },
    }),
    prisma.product.findMany({
      where,
      distinct: ['brand'],
      select: { brand: true },
      orderBy: { brand: 'asc' },
    }),
    prisma.product.aggregate({ where, _min: { priceBani: true }, _max: { priceBani: true } }),
    attrs.some((a) => a.key === 'dimensions')
      ? prisma.airlineCabinSize.findMany({ where: { enabled: true }, orderBy: { position: 'asc' } })
      : Promise.resolve([]),
  ]);

  const attributes: FilterAttribute[] = filterable
    .map((a) => ({
      id: a.id,
      key: a.key,
      param: attributeParam(a.key),
      type: a.type as 'COLOR' | 'SELECT',
      name: pickName(
        attrNames.filter((n) => n.attributeId === a.id),
        locale,
      ),
      options: options
        .filter((o) => o.attributeId === a.id)
        .map((o) => ({ key: o.key, name: pickName(o.translations, locale), colorHex: o.colorHex })),
    }))
    .filter((a) => a.options.length > 0);

  const min = priceAgg._min.priceBani;
  const max = priceAgg._max.priceBani;
  const seenAirline = new Set<string>();
  const cabinAirlines = airlines.flatMap((r) => {
    const key = slugify(r.airline);
    if (seenAirline.has(key)) return [];
    seenAirline.add(key);
    return [{ key, name: r.airline }];
  });
  return {
    attributes,
    brands: brandRows.map((b) => b.brand),
    price:
      min == null || max == null
        ? null
        : { minLei: Math.floor(min / 100), maxLei: Math.ceil(max / 100) },
    cabinAirlines,
  };
}

/** SPEC 4.3: 24 per page; the env override exists for tests and demos only. */
export const catalogPageSize = () => Number(process.env.CATALOG_PAGE_SIZE) || PAGE_SIZE;

export type Listing = {
  cards: ProductCardData[];
  total: number;
  page: number;
  pageCount: number;
};

export type CardLabels = {
  discount: (percent: number) => string;
  isNew: string;
  limitedStock: string;
};

async function loadCandidates(
  categoryIds: string[],
  q: CatalogQuery,
  facets: Facets,
  locale: AppLocale,
) {
  const where: Prisma.ProductWhereInput = { ...productWhere(categoryIds) };
  const and: Prisma.ProductWhereInput[] = [];
  if (q.brands.length)
    and.push({ brand: { in: facets.brands.filter((b) => q.brands.includes(slugify(b))) } });
  if (q.priceMinLei != null) and.push({ priceBani: { gte: q.priceMinLei * 100 } });
  if (q.priceMaxLei != null) and.push({ priceBani: { lte: q.priceMaxLei * 100 + 99 } });
  for (const attr of facets.attributes) {
    const wanted = q.filters[attr.param];
    if (wanted?.length)
      and.push({
        attributeValues: { some: { attributeId: attr.id, option: { key: { in: wanted } } } },
      });
  }
  if (and.length) where.AND = and;

  const rows = await prisma.product.findMany({
    where,
    select: {
      id: true,
      variantGroupId: true,
      priceBani: true,
      publishedAt: true,
      createdAt: true,
      supplierStock: true,
      stockBuffer: true,
      heightCm: true,
      widthCm: true,
      depthCm: true,
      weightKg: true,
      translations: {
        where: { locale: { in: [locale, 'ro'] } },
        select: { locale: true, name: true },
      },
    },
  });

  let airline: {
    heightCm: number;
    widthCm: number;
    depthCm: number;
    maxWeightKg: number | null;
  }[] = [];
  if (q.cabin) {
    const all = await prisma.airlineCabinSize.findMany({ where: { enabled: true } });
    airline = all
      .filter((a) => slugify(a.airline) === q.cabin)
      .map((a) => ({
        heightCm: a.maxHeightCm,
        widthCm: a.maxWidthCm,
        depthCm: a.maxDepthCm,
        maxWeightKg: a.maxWeightKg,
      }));
  }

  const ratings = new Map<string, number>();
  if (q.sort === 'rating' && rows.length) {
    const agg = await prisma.review.groupBy({
      by: ['productId'],
      where: { status: 'APPROVED', productId: { in: rows.map((r) => r.id) } },
      _avg: { rating: true },
    });
    for (const a of agg) if (a._avg.rating != null) ratings.set(a.productId, a._avg.rating);
  }

  return rows
    .filter((r) => {
      if (q.inStock && availableQuantity(r.supplierStock, r.stockBuffer) <= 0) return false;
      if (q.cabin) {
        // Cabin compatibility needs a known airline allowance and known product dimensions.
        if (!airline.length) return false;
        return airline.some((limit) => cabinFit(r, limit).fits);
      }
      return true;
    })
    .map((r): ListingCandidate => ({
      id: r.id,
      groupId: r.variantGroupId,
      priceBani: r.priceBani,
      publishedAt: (r.publishedAt ?? r.createdAt).getTime(),
      name: pickName(r.translations, locale),
      available: availableQuantity(r.supplierStock, r.stockBuffer),
      rating: ratings.get(r.id) ?? null,
    }));
}

export async function loadCards(
  ids: string[],
  locale: AppLocale,
  labels: CardLabels,
): Promise<ProductCardData[]> {
  if (!ids.length) return [];
  const products = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: {
      translations: { where: { locale: { in: [locale, 'ro'] } } },
      images: {
        orderBy: { position: 'asc' },
        take: 2,
        include: { translations: { where: { locale: { in: [locale, 'ro'] } } } },
      },
    },
  });
  const groupIds = [
    ...new Set(products.flatMap((p) => (p.variantGroupId ? [p.variantGroupId] : []))),
  ];
  const siblings = groupIds.length
    ? await prisma.product.findMany({
        where: { variantGroupId: { in: groupIds }, status: 'ACTIVE' },
        select: {
          variantGroupId: true,
          attributeValues: {
            where: { attribute: { key: 'color' } },
            select: {
              option: { select: { key: true, colorHex: true, position: true, translations: true } },
            },
          },
        },
      })
    : [];
  const swatchesByGroup = new Map<
    string,
    Map<string, { pos: number; color: string; name: string }>
  >();
  for (const s of siblings) {
    if (!s.variantGroupId) continue;
    const m = swatchesByGroup.get(s.variantGroupId) ?? new Map();
    for (const v of s.attributeValues) {
      const o = v.option;
      if (o?.colorHex)
        m.set(o.key, {
          pos: o.position,
          color: o.colorHex,
          name: pickName(o.translations, locale),
        });
    }
    swatchesByGroup.set(s.variantGroupId, m);
  }

  const now = Date.now();
  const limitedThreshold = await getLimitedStockThreshold();
  const byId = new Map(products.map((p) => [p.id, p]));
  const sales = await resolveSalePrices(ids, locale, new Date(now));
  const ratings = await loadCardRatings(ids);
  return ids.flatMap((id) => {
    const p = byId.get(id);
    if (!p) return [];
    const t =
      p.translations.find((x) => x.locale === locale) ??
      p.translations.find((x) => x.locale === 'ro');
    if (!t) return [];
    const badges: { variant: BadgeVariant; label: string }[] = [];
    const sale = sales.get(id);
    const priceBani = sale?.priceBani ?? p.priceBani;
    const compareAtBani = sale ? sale.compareAtBani : p.compareAtPriceBani;
    const pct = compareAtBani ? discountPercent(compareAtBani, priceBani) : 0;
    if (pct > 0) badges.push({ variant: 'sale', label: labels.discount(pct) });
    if (sale?.badgeText) badges.push({ variant: 'sale', label: sale.badgeText });
    if (p.isNewUntil && p.isNewUntil.getTime() > now)
      badges.push({ variant: 'new', label: labels.isNew });
    if (
      stockStatus(availableQuantity(p.supplierStock, p.stockBuffer), limitedThreshold) === 'limited'
    )
      badges.push({ variant: 'low-stock', label: labels.limitedStock });
    const [first, second] = p.images;
    const swatches = p.variantGroupId
      ? [...(swatchesByGroup.get(p.variantGroupId)?.values() ?? [])].sort((a, b) => a.pos - b.pos)
      : [];
    return [
      {
        id: p.id,
        href: { pathname: '/p/[slug]', params: { slug: t.slug } } as unknown as Href,
        name: t.name,
        brand: p.brand,
        priceBani,
        compareAtBani,
        imageUrl: first?.url ?? null,
        hoverImageUrl: second?.url ?? null,
        imageAlt: first
          ? pickName(
              first.translations.map((x) => ({ locale: x.locale, name: x.alt })),
              locale,
            )
          : undefined,
        badges,
        swatches: swatches.length > 1 ? swatches.map(({ color, name }) => ({ color, name })) : [],
        rating: ratings.get(id) ?? null,
      } satisfies ProductCardData,
    ];
  });
}

/** One page of a category listing, filtered and sorted per the query. */
export async function getListing(
  category: CategoryView,
  facets: Facets,
  q: CatalogQuery,
  locale: AppLocale,
  labels: CardLabels,
  pageSize = catalogPageSize(),
): Promise<Listing> {
  const candidates = await loadCandidates(descendantIds(category), q, facets, locale);
  // TODO(scale): in-memory grouping/sorting is fine for a catalogue of a few thousand products;
  // move it to SQL (window functions) if the supplier import grows well beyond that.
  const sorted = buildListing(candidates, q.sort);
  const slice = pageSlice(sorted.length, q.page, pageSize);
  const ids = sorted.slice(slice.offset, slice.offset + slice.limit).map((c) => c.id);
  const cards = await loadCards(ids, locale, labels);
  return { cards, total: sorted.length, page: slice.page, pageCount: slice.pageCount };
}

/** Facets by category key, computed once per request (page body and metadata both need them). */
export const getCategoryFacets = cache(
  async (locale: AppLocale, categoryKey: string): Promise<Facets> => {
    const trail = findTrailByKey(await getCategoryTree(locale), categoryKey);
    const category = trail?.at(-1);
    if (!trail || !category) throw new Error(`Unknown category: ${categoryKey}`);
    return getFacets(category, trail, locale);
  },
);
