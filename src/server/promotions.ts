import {
  promotionMatches,
  saleState,
  type PromotionRule,
  type PromotionTargetSpec,
  type SaleState,
} from '@/domain/promotion';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';

type LoadedRule = { rule: PromotionRule; targets: PromotionTargetSpec[] };

/** Enabled promotions (optionally only those whose window contains `now`), with the badge text for a locale. */
async function loadRules(locale: AppLocale, activeAt?: Date): Promise<LoadedRule[]> {
  const rows = await prisma.promotion.findMany({
    where: {
      enabled: true,
      ...(activeAt
        ? { startsAt: { lte: activeAt }, OR: [{ endsAt: null }, { endsAt: { gt: activeAt } }] }
        : {}),
    },
    include: { targets: true, translations: true },
  });
  return rows.map((r) => {
    const t =
      r.translations.find((x) => x.locale === locale) ??
      r.translations.find((x) => x.locale === 'ro');
    return {
      rule: {
        id: r.id,
        type: r.type,
        value: r.value,
        startsAt: r.startsAt,
        endsAt: r.endsAt,
        showCountdown: r.showCountdown,
        badgeText: t?.badgeText ?? null,
      },
      targets: r.targets.map((x) => ({
        productId: x.productId,
        categoryId: x.categoryId,
        variantGroupCode: x.variantGroupCode,
      })),
    };
  });
}

/** category id -> the category and all its ancestors (a promotion on "Bags" covers "Shoulder bags"). */
export async function ancestorIndex(): Promise<Map<string, string[]>> {
  const cats = await prisma.category.findMany({ select: { id: true, parentId: true } });
  const parent = new Map(cats.map((c) => [c.id, c.parentId]));
  const out = new Map<string, string[]>();
  for (const c of cats) {
    const chain: string[] = [];
    for (let id: string | null | undefined = c.id; id && chain.length < 10; id = parent.get(id))
      chain.push(id);
    out.set(c.id, chain);
  }
  return out;
}

type ProductContext = {
  id: string;
  priceBani: number;
  compareAtPriceBani: number | null;
  categoryIds: string[];
  variantGroupCode: string | null;
};

async function loadProducts(ids: string[]): Promise<ProductContext[]> {
  const [rows, anc] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        priceBani: true,
        compareAtPriceBani: true,
        categories: { select: { categoryId: true } },
        variantGroup: { select: { code: true } },
      },
    }),
    ancestorIndex(),
  ]);
  return rows.map((p) => ({
    id: p.id,
    priceBani: p.priceBani,
    compareAtPriceBani: p.compareAtPriceBani,
    categoryIds: [...new Set(p.categories.flatMap((c) => anc.get(c.categoryId) ?? [c.categoryId]))],
    variantGroupCode: p.variantGroup?.code ?? null,
  }));
}

const rulesFor = (p: ProductContext, all: LoadedRule[]) =>
  all
    .filter((r) =>
      promotionMatches(r.targets, {
        productId: p.id,
        categoryIds: p.categoryIds,
        variantGroupCode: p.variantGroupCode,
      }),
    )
    .map((r) => r.rule);

/**
 * The price a shopper pays right now for each product that is under an active promotion (products
 * without one are not in the map: use their own price). Resolved at read time, so a promotion starts
 * and ends by itself; the cart and the order take the same value.
 */
export async function resolveSalePrices(
  productIds: string[],
  locale: AppLocale,
  now = new Date(),
): Promise<Map<string, SaleState>> {
  const out = new Map<string, SaleState>();
  if (productIds.length === 0) return out;
  const rules = await loadRules(locale, now);
  if (rules.length === 0) return out;
  for (const p of await loadProducts(productIds)) {
    const state = saleState({
      priceBani: p.priceBani,
      compareAtBani: p.compareAtPriceBani,
      rules: rulesFor(p, rules),
      now,
    });
    if (state.promotionId) out.set(p.id, state);
  }
  return out;
}

/** Ids of the products under an active promotion (for the home page "Promoții" block). */
export async function productsOnPromotion(
  productIds: string[],
  locale: AppLocale,
  now = new Date(),
): Promise<Set<string>> {
  return new Set((await resolveSalePrices(productIds, locale, now)).keys());
}

/** Every enabled promotion that applies to one product, active or not (for the Omnibus price timeline). */
export async function applicableRules(
  productId: string,
  locale: AppLocale,
): Promise<PromotionRule[]> {
  const rules = await loadRules(locale);
  if (rules.length === 0) return [];
  const [p] = await loadProducts([productId]);
  return p ? rulesFor(p, rules) : [];
}
