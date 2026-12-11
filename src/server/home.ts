import { productsOnPromotion } from '@/server/promotions';
import type { ComponentProps } from 'react';
import type { PlaceholderKind } from '@/components/shop/placeholder-image';
import type { ProductCardData } from '@/components/shop/product-card';
import { buildListing, type ListingCandidate } from '@/domain/catalog-listing';
import { mergeContent } from '@/domain/home-block-form';
import { activeBlocks, parseLinkSpec, type HomeBlockType } from '@/domain/home-blocks';
import { availableQuantity } from '@/domain/stock';
import type { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { slugify } from '@/lib/slug';
import { prisma } from '@/server/db';
import { getCategoryTree, findTrailByKey, type CategoryView } from './catalog/categories';
import { loadCards, type CardLabels } from './catalog/listing';

type Href = ComponentProps<typeof Link>['href'];

export type HeroSlide = {
  id: string;
  eyebrow: string | null;
  title: string;
  text: string | null;
  cta: string | null;
  imageUrl: string | null;
  imageAlt: string;
  href: Href | null;
};

export type HomeBlockView =
  | {
      id: string;
      type: 'hero';
      slides: HeroSlide[];
      secondary: { label: string; href: Href } | null;
    }
  | {
      id: string;
      type: 'category_tiles';
      tiles: { key: string; name: string; href: Href; kind: PlaceholderKind }[];
    }
  | {
      id: string;
      type: 'new_products' | 'promotions';
      title: string;
      viewAll: string | null;
      href: Href | null;
      cards: ProductCardData[];
      countdownEndsAt: string | null;
    }
  | {
      id: string;
      type: 'travel_guide';
      eyebrow: string | null;
      title: string;
      text: string | null;
      cta: string;
      href: Href | null;
      airlines: { name: string; bagType: string; size: string }[];
    }
  | { id: string; type: 'usp'; items: { icon: string; title: string; text: string }[] }
  | { id: string; type: 'newsletter'; title: string; text: string };

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

const KIND_BY_CATEGORY: Record<string, PlaceholderKind> = {
  suitcases: 'suitcase',
  'medium-size': 'suitcase',
  'large-size': 'suitcase',
  'luggage-sets': 'suitcase',
  backpacks: 'backpack',
  'womens-backpacks': 'backpack',
  'toiletry-bags': 'cosmetic',
};

function resolveHref(spec: string | null | undefined, tree: CategoryView[]): Href | null {
  const target = parseLinkSpec(spec);
  if (!target) return null;
  if (target.kind === 'route') return target.path as unknown as Href;
  const trail = findTrailByKey(tree, target.key);
  const category = trail?.at(-1);
  if (!category) return null;
  const query = target.query ? Object.fromEntries(new URLSearchParams(target.query)) : undefined;
  return { pathname: '/[...path]', params: { path: category.path }, query } as unknown as Href;
}

type Source = 'new' | 'sale';

async function pickCards(
  source: Source,
  count: number,
  locale: AppLocale,
  labels: CardLabels,
  now: Date,
) {
  const rows = await prisma.product.findMany({
    where: { status: 'ACTIVE' },
    select: {
      id: true,
      variantGroupId: true,
      priceBani: true,
      compareAtPriceBani: true,
      publishedAt: true,
      createdAt: true,
      isNewUntil: true,
      supplierStock: true,
      stockBuffer: true,
      translations: {
        where: { locale: { in: [locale, 'ro'] } },
        select: { locale: true, name: true },
      },
    },
  });
  const isNew = new Set(rows.filter((r) => r.isNewUntil && r.isNewUntil > now).map((r) => r.id));
  const toCandidate = (r: (typeof rows)[number]): ListingCandidate => ({
    id: r.id,
    groupId: r.variantGroupId,
    priceBani: r.priceBani,
    publishedAt: (r.publishedAt ?? r.createdAt).getTime(),
    name: (r.translations.find((t) => t.locale === locale) ?? r.translations[0])?.name ?? '',
    available: availableQuantity(r.supplierStock, r.stockBuffer),
    rating: null,
  });
  // "Promoții": products with an old price above the price, or under an active promotion.
  const onPromotion =
    source === 'sale'
      ? await productsOnPromotion(
          rows.map((r) => r.id),
          locale,
          now,
        )
      : new Set<string>();
  const pool =
    source === 'sale'
      ? rows.filter(
          (r) =>
            onPromotion.has(r.id) || (r.compareAtPriceBani && r.compareAtPriceBani > r.priceBani),
        )
      : rows;
  const ordered = buildListing(pool.map(toCandidate), source === 'new' ? 'newest' : 'recommended');
  // "New" shows products flagged as new first, then the most recent ones.
  const ranked =
    source === 'new'
      ? [...ordered.filter((c) => isNew.has(c.id)), ...ordered.filter((c) => !isNew.has(c.id))]
      : ordered;
  return loadCards(
    ranked.slice(0, count).map((c) => c.id),
    locale,
    labels,
  );
}

export async function loadHome(
  locale: AppLocale,
  labels: CardLabels,
  now = new Date(),
): Promise<HomeBlockView[]> {
  const [blocks, tree] = await Promise.all([
    prisma.homepageBlock.findMany({
      include: {
        translations: true,
        banners: { include: { translations: true }, orderBy: { position: 'asc' } },
      },
    }),
    getCategoryTree(locale),
  ]);
  const out: HomeBlockView[] = [];
  for (const b of activeBlocks(blocks, now)) {
    // Per field: the language's own text where there is one, Romanian elsewhere.
    const content = mergeContent(
      rec(b.translations.find((t) => t.locale === 'ro')?.content),
      locale === 'ro' ? {} : rec(b.translations.find((t) => t.locale === locale)?.content),
    );
    const config = rec(b.config);
    const type: HomeBlockType = b.type;
    switch (type) {
      case 'hero': {
        const slides: HeroSlide[] = b.banners
          .filter(
            (x) => x.enabled && (!x.startsAt || x.startsAt <= now) && (!x.endsAt || x.endsAt > now),
          )
          .flatMap((x) => {
            const t =
              x.translations.find((y) => y.locale === locale) ??
              x.translations.find((y) => y.locale === 'ro');
            return t
              ? [
                  {
                    id: x.id,
                    eyebrow: t.eyebrow,
                    title: t.title,
                    text: t.text,
                    cta: t.ctaLabel,
                    imageUrl: x.imageUrl,
                    imageAlt: t.imageAlt ?? t.title,
                    href: resolveHref(x.linkTo, tree),
                  },
                ]
              : [];
          });
        if (!slides.length) break;
        const secondaryHref = resolveHref(str(config.secondaryLinkTo), tree);
        const secondaryLabel = str(content.secondaryCta);
        out.push({
          id: b.id,
          type,
          slides,
          secondary:
            secondaryHref && secondaryLabel ? { label: secondaryLabel, href: secondaryHref } : null,
        });
        break;
      }
      case 'category_tiles': {
        const keys = Array.isArray(config.categoryKeys)
          ? config.categoryKeys.filter((k): k is string => typeof k === 'string')
          : [];
        const tiles = keys.flatMap((key) => {
          const c = findTrailByKey(tree, key)?.at(-1);
          return c
            ? [
                {
                  key,
                  name: c.name,
                  href: resolveHref(`category:${key}`, tree)!,
                  kind: KIND_BY_CATEGORY[key] ?? ('bag' as const),
                },
              ]
            : [];
        });
        if (tiles.length) out.push({ id: b.id, type, tiles });
        break;
      }
      case 'new_products':
      case 'promotions': {
        const count =
          typeof config.count === 'number' ? Math.min(12, Math.max(1, config.count)) : 4;
        const cards = await pickCards(
          type === 'new_products' ? 'new' : 'sale',
          count,
          locale,
          labels,
          now,
        );
        if (!cards.length) break;
        const ends = str(config.countdownEndsAt);
        out.push({
          id: b.id,
          type,
          title: str(content.title) ?? '',
          viewAll: str(content.viewAll),
          href: resolveHref(str(config.linkTo), tree),
          cards,
          countdownEndsAt: ends && new Date(ends) > now ? ends : null,
        });
        break;
      }
      case 'travel_guide': {
        const limit = typeof config.airlines === 'number' ? config.airlines : 4;
        const rows = await prisma.airlineCabinSize.findMany({
          where: { enabled: true },
          orderBy: { position: 'asc' },
          take: limit,
        });
        const fmt = (n: number) =>
          new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
        const first = rows[0];
        const base = resolveHref(str(config.linkTo), tree) as unknown as {
          query?: Record<string, string>;
        } | null;
        out.push({
          id: b.id,
          type,
          eyebrow: str(content.eyebrow),
          title: str(content.title) ?? '',
          text: str(content.text),
          cta: str(content.cta) ?? '',
          href: base
            ? ({
                ...base,
                query: {
                  ...(base.query ?? {}),
                  ...(first ? { cabina: slugify(first.airline) } : {}),
                },
              } as unknown as Href)
            : null,
          airlines: rows.map((r) => ({
            name: r.airline,
            bagType: r.bagType,
            size: `${fmt(r.maxHeightCm)} × ${fmt(r.maxWidthCm)} × ${fmt(r.maxDepthCm)} cm`,
          })),
        });
        break;
      }
      case 'usp': {
        const items = Array.isArray(content.items)
          ? content.items.map(rec).flatMap((i) => {
              const title = str(i.title);
              return title
                ? [{ icon: str(i.icon) ?? 'shield', title, text: str(i.text) ?? '' }]
                : [];
            })
          : [];
        if (items.length) out.push({ id: b.id, type, items });
        break;
      }
      case 'newsletter':
        out.push({
          id: b.id,
          type,
          title: str(content.title) ?? '',
          text: str(content.text) ?? '',
        });
        break;
    }
  }
  return out;
}
