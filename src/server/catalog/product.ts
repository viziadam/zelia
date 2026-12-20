import { cache } from 'react';
import type { ProductCardData } from '@/components/shop/product-card';
import { cabinFit } from '@/domain/cabin';
import { lowestPriorPrice } from '@/domain/omnibus';
import { effectivePriceHistory } from '@/domain/promotion';
import { applicableRules, resolveSalePrices } from '@/server/promotions';
import { availableQuantity, stockStatus, type StockStatus } from '@/domain/stock';
import { variantChoices, type VariantInfo } from '@/domain/variants';
import { isVatMode, vatDisplay, type VatDisplay } from '@/domain/vat';
import { estimateDelivery } from '@/domain/delivery';
import { isTranslated } from '@/domain/seo';
import type { AppLocale } from '@/i18n/routing';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { pointsEarned } from '@/domain/loyalty';
import { loadLoyaltyConfig } from '@/server/loyalty';
import { prisma } from '@/server/db';
import { asInt, getSettings } from '@/server/settings';
import { getHolidays, getLimitedStockThreshold } from '@/server/store-settings';
import { descendantIds, findTrailById, getCategoryTree, type CategoryView } from './categories';
import { loadCards, type CardLabels } from './listing';

const LOCALES: AppLocale[] = ['ro', 'hu', 'en'];

const pick = <T extends { locale: string }>(rows: T[], locale: AppLocale) =>
  rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === 'ro');

export type VariantOption = {
  key: string;
  name: string;
  /** Swatch colour for the colour axis. */
  colorHex: string | null;
  slug: string;
  active: boolean;
  soldOut: boolean;
};

export type SpecRow = { label: string; value: string };

export type ProductView = {
  id: string;
  sku: string;
  manufacturerSku: string | null;
  brand: string;
  name: string;
  slug: string;
  /** Slug per locale (falls back to Romanian) for hreflang and the language switcher. */
  slugs: Record<AppLocale, string>;
  /** True per locale when the product has its own name and description (it is then indexable in that language). */
  translated: Record<AppLocale, boolean>;
  descriptionShort: string | null;
  descriptionLong: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  priceBani: number;
  compareAtBani: number | null;
  /** Active promotion: its badge text and when it ends (countdown), if shown. */
  promotion: {
    badgeText: string | null;
    countdownEndsAt: string | null;
    endsAt: string | null;
  } | null;
  /** Reference price for the Omnibus note, only when discounted. */
  lowestPriorBani: number | null;
  isNew: boolean;
  images: { url: string; alt: string }[];
  available: number;
  stock: StockStatus;
  delivery: { from: string; to: string } | null;
  colors: VariantOption[];
  sizes: VariantOption[];
  activeColorName: string | null;
  activeSizeName: string | null;
  specs: SpecRow[];
  gpsr: {
    name: string | null;
    address: string | null;
    email: string | null;
    warnings: string | null;
  };
  cabin: { airline: string; fits: boolean }[] | null;
  trail: CategoryView[];
  vat: VatDisplay;
  vatNoteOverride: string | null;
  loyaltyEnabled: boolean;
  /** Points the customer earns on this price (0 when the program is off). */
  earnPoints: number;
};

const fmt = (n: number, locale: AppLocale) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n);

/** Finds a product by slug in the request locale, falling back to a Romanian slug. */
export const findProductBySlug = cache(async (locale: AppLocale, slug: string) => {
  const rows = await prisma.productTranslation.findMany({
    where: { slug, locale: { in: [locale, 'ro'] }, product: { status: 'ACTIVE' } },
    select: { productId: true, locale: true },
  });
  return (rows.find((r) => r.locale === locale) ?? rows[0])?.productId ?? null;
});

export const getProductView = cache(
  async (
    locale: AppLocale,
    productId: string,
    now: Date = new Date(),
  ): Promise<ProductView | null> => {
    const p = await prisma.product.findFirst({
      where: { id: productId, status: 'ACTIVE' },
      include: {
        translations: true,
        images: { orderBy: { position: 'asc' }, include: { translations: true } },
        attributeValues: {
          include: {
            attribute: { include: { translations: true } },
            option: { include: { translations: true } },
          },
        },
        categories: true,
        variantGroup: {
          include: {
            products: {
              where: { status: 'ACTIVE' },
              include: {
                translations: true,
                attributeValues: {
                  where: { attribute: { key: { in: ['color', 'size'] } } },
                  include: { attribute: true, option: { include: { translations: true } } },
                },
              },
            },
          },
        },
      },
    });
    if (!p) return null;
    const t = pick(p.translations, locale);
    const tRo = pick(p.translations, 'ro');
    if (!t || !tRo) return null;

    const slugs = Object.fromEntries(
      LOCALES.map((l) => [l, (pick(p.translations, l) ?? tRo).slug]),
    ) as Record<AppLocale, string>;

    // Variants
    const rawGroup = p.variantGroup?.products ?? [p as never];
    type G = (typeof rawGroup)[number];
    const optionOf = (v: G, key: 'color' | 'size') =>
      (
        v.attributeValues as {
          attribute: { key: string };
          option: { key: string; position: number } | null;
        }[]
      ).find((a) => a.attribute.key === key)?.option ?? null;
    // Display order = option order (colour, then size), so swatches and size chips are stable.
    const group = [...rawGroup].sort(
      (a, b) =>
        (optionOf(a, 'color')?.position ?? 0) - (optionOf(b, 'color')?.position ?? 0) ||
        (optionOf(a, 'size')?.position ?? 0) - (optionOf(b, 'size')?.position ?? 0),
    );
    const infos: VariantInfo[] = group.map((v) => ({
      id: v.id,
      color: optionOf(v, 'color')?.key ?? null,
      size: optionOf(v, 'size')?.key ?? null,
      available: availableQuantity(v.supplierStock, v.stockBuffer),
    }));
    const choices = variantChoices(infos, p.id);
    const byId = new Map(group.map((v) => [v.id, v]));
    const toOptions = (list: typeof choices.colors, axis: 'color' | 'size'): VariantOption[] =>
      list.flatMap((c) => {
        const target = byId.get(c.targetId);
        if (!target) return [];
        const opt = optionOf(target, axis) as {
          key: string;
          colorHex: string | null;
          translations: { locale: string; name: string }[];
        } | null;
        const tt = pick(target.translations, locale);
        if (!opt || !tt) return [];
        return [
          {
            key: c.key,
            name: pick(opt.translations, locale)?.name ?? c.key,
            colorHex: opt.colorHex,
            slug: tt.slug,
            active: c.active,
            soldOut: c.soldOut,
          },
        ];
      });
    const colors = toOptions(choices.colors, 'color');
    const sizes = toOptions(choices.sizes, 'size');

    const available = availableQuantity(p.supplierStock, p.stockBuffer);

    // Specifications
    const specs: SpecRow[] = [];
    const attrName = (a: { translations: { locale: string; name: string }[] }) =>
      pick(a.translations, locale)?.name ?? '';
    const sorted = [...p.attributeValues].sort(
      (a, b) => a.attribute.position - b.attribute.position,
    );
    const hasDims = p.heightCm != null && p.widthCm != null && p.depthCm != null;
    for (const a of sorted) {
      const key = a.attribute.key;
      if (key === 'color' || key === 'size') continue;
      if (a.attribute.productField) continue; // rendered from the product columns below
      const unit = a.attribute.unit ? ` ${a.attribute.unit}` : '';
      const value = a.option
        ? (pick(a.option.translations, locale)?.name ?? '')
        : a.valueText
          ? a.valueText
          : a.valueNumber != null
            ? `${fmt(a.valueNumber, locale)}${unit}`
            : '';
      if (value) specs.push({ label: attrName(a.attribute), value });
    }
    const fieldRows = await prisma.attribute.findMany({
      where: { productField: { not: null } },
      include: { translations: true },
      orderBy: { position: 'asc' },
    });
    const fieldSpecs: SpecRow[] = [];
    for (const a of fieldRows) {
      let value: string | null = null;
      if (a.productField === 'dimensions' && hasDims)
        value = `${fmt(p.heightCm!, locale)} × ${fmt(p.widthCm!, locale)} × ${fmt(p.depthCm!, locale)} cm`;
      if (a.productField === 'weightKg' && p.weightKg != null)
        value = `${fmt(p.weightKg, locale)} kg`;
      if (a.productField === 'volumeL' && p.volumeL != null) value = `${fmt(p.volumeL, locale)} l`;
      if (value) fieldSpecs.push({ label: attrName(a), value });
    }

    // Category trail (primary category first)
    const tree = await getCategoryTree(locale);
    const primary = p.categories.find((c) => c.isPrimary) ?? p.categories[0];
    const trail = (primary && findTrailById(tree, primary.categoryId)) || [];

    // Active promotion (resolved now) and the Omnibus note: the price history includes the promotion windows
    const sale = (await resolveSalePrices([p.id], locale, now)).get(p.id);
    const priceBani = sale?.priceBani ?? p.priceBani;
    const compareAtBani = sale ? sale.compareAtBani : p.compareAtPriceBani;
    let lowestPriorBani: number | null = null;
    if (compareAtBani && compareAtBani > priceBani) {
      const [history, rules] = await Promise.all([
        prisma.priceHistory.findMany({
          where: { productId: p.id },
          orderBy: { effectiveFrom: 'asc' },
        }),
        applicableRules(p.id, locale),
      ]);
      lowestPriorBani = lowestPriorPrice(effectivePriceHistory(history, rules, now), now);
    }

    // Delivery window from the default shipping method
    const ship = await prisma.shippingMethod.findFirst({
      where: { enabled: true },
      orderBy: { position: 'asc' },
    });
    const holidays = await getHolidays();
    const delivery =
      ship && available > 0
        ? (() => {
            const e = estimateDelivery({
              now,
              timeZone: SHOP_TIME_ZONE,
              cutoffTime: ship.cutoffTime,
              handlingDays: ship.handlingDays,
              minDays: ship.minDays,
              maxDays: ship.maxDays,
              holidays,
            });
            return { from: e.from, to: e.to };
          })()
        : null;

    // Cabin checker (only for products with known dimensions in a category with airlines)
    let cabin: ProductView['cabin'] = null;
    if (hasDims) {
      const airlines = await prisma.airlineCabinSize.findMany({
        where: { enabled: true, bagType: 'cabină' },
        orderBy: { position: 'asc' },
      });
      const inSuitcases = trail.some((c) => c.key === 'suitcases');
      if (inSuitcases && airlines.length)
        cabin = airlines.map((a) => ({
          airline: a.airline,
          fits: cabinFit(p, {
            heightCm: a.maxHeightCm,
            widthCm: a.maxWidthCm,
            depthCm: a.maxDepthCm,
            maxWeightKg: a.maxWeightKg,
          }).fits,
        }));
    }

    const settings = await getSettings([
      'vat.mode',
      'vat.rateBps',
      'vat.note.' + locale,
      'loyalty.enabled',
    ]);
    const mode = isVatMode(settings['vat.mode']) ? settings['vat.mode'] : 'HU_SUBJECT_EXEMPT';
    const noteOverride = settings['vat.note.' + locale];

    return {
      id: p.id,
      sku: p.sku,
      manufacturerSku: p.manufacturerSku,
      brand: p.brand,
      name: t.name,
      slug: t.slug,
      slugs,
      translated: Object.fromEntries(
        LOCALES.map((l) => [l, isTranslated(p.translations.find((x) => x.locale === l))]),
      ) as Record<AppLocale, boolean>,
      descriptionShort: t.descriptionShort,
      descriptionLong: t.descriptionLong,
      seoTitle: t.seoTitle,
      seoDescription: t.seoDescription,
      priceBani,
      compareAtBani,
      promotion: sale
        ? {
            badgeText: sale.badgeText,
            countdownEndsAt: sale.countdownEndsAt ? sale.countdownEndsAt.toISOString() : null,
            endsAt: sale.endsAt ? sale.endsAt.toISOString() : null,
          }
        : null,
      lowestPriorBani,
      isNew: !!p.isNewUntil && p.isNewUntil.getTime() > now.getTime(),
      images: p.images.map((i) => ({
        url: i.url,
        alt:
          pick(
            i.translations.map((x) => ({ locale: x.locale, alt: x.alt })),
            locale,
          )?.alt ?? t.name,
      })),
      available,
      stock: stockStatus(available, await getLimitedStockThreshold()),
      delivery,
      colors,
      sizes,
      activeColorName: colors.find((c) => c.active)?.name ?? null,
      activeSizeName: sizes.find((s) => s.active)?.name ?? null,
      specs: [...fieldSpecs, ...specs],
      gpsr: {
        name: p.gpsrManufacturerName,
        address: p.gpsrManufacturerAddress,
        email: p.gpsrManufacturerEmail,
        warnings: t.gpsrWarnings,
      },
      cabin,
      trail,
      vat: vatDisplay(mode, asInt(settings['vat.rateBps'], 2100)),
      vatNoteOverride: typeof noteOverride === 'string' && noteOverride ? noteOverride : null,
      loyaltyEnabled: settings['loyalty.enabled'] === true,
      earnPoints: pointsEarned(priceBani, await loadLoyaltyConfig()),
    };
  },
);

/**
 * Similar products: first from the primary category, then widening to its parent and root subtree
 * until `limit` cards (one per variant group, sellable first) are found.
 */
export async function getRelatedCards(
  productId: string,
  trail: CategoryView[],
  locale: AppLocale,
  labels: CardLabels,
  limit = 4,
): Promise<ProductCardData[]> {
  const self = await prisma.product.findUnique({
    where: { id: productId },
    select: { variantGroupId: true },
  });
  if (!self || !trail.length) return [];
  const tiers = [trail.at(-1)!, trail.at(-2), trail[0]]
    .filter((c): c is CategoryView => !!c)
    .map((c) => descendantIds(c));
  const seen = new Set<string>(self.variantGroupId ? [self.variantGroupId] : []);
  const ids: string[] = [];
  for (const categoryIds of tiers) {
    const rows = await prisma.product.findMany({
      where: {
        status: 'ACTIVE',
        id: { notIn: [productId, ...ids] },
        categories: { some: { categoryId: { in: categoryIds } } },
      },
      orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
      select: { id: true, variantGroupId: true, supplierStock: true, stockBuffer: true },
      take: 60,
    });
    const sellable = (r: (typeof rows)[number]) =>
      availableQuantity(r.supplierStock, r.stockBuffer) > 0;
    for (const r of [...rows].sort((a, b) => Number(sellable(b)) - Number(sellable(a)))) {
      const key = r.variantGroupId ?? r.id;
      if (seen.has(key)) continue;
      seen.add(key);
      ids.push(r.id);
      if (ids.length >= limit) return loadCards(ids, locale, labels);
    }
  }
  return loadCards(ids, locale, labels);
}
