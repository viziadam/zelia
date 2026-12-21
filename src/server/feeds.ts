import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import {
  FEED_FILES,
  renderFeed,
  splitPublishable,
  type FeedIssue,
  type FeedKind,
  type FeedProduct,
} from '@/domain/feeds';
import { isTranslated } from '@/domain/seo';
import { availableQuantity } from '@/domain/stock';
import { localizedPath } from '@/i18n/paths';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { writeAudit } from '@/server/audit';
import { findTrailById, getCategoryTree } from '@/server/catalog/categories';
import { prisma } from '@/server/db';
import { resolveSalePrices } from '@/server/promotions';
import { getStoreInfo } from '@/server/store-settings';

export const FEED_KINDS = Object.keys(FEED_FILES) as FeedKind[];

const TOKEN_KEY = 'feeds.token';
const enabledKey = (kind: FeedKind) => `feeds.enabled.${kind}`;
const fetchedKey = (kind: FeedKind, locale: AppLocale) => `feeds.lastFetch.${kind}.${locale}`;

const pick = <T extends { locale: string }>(rows: T[], locale: AppLocale) =>
  rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === 'ro');

// ───────────── Token and switches ─────────────

/** The secret that is part of every feed address. Created on first use; only authorised admins ever see it. */
export async function getFeedToken(): Promise<string> {
  const existing = await prisma.setting.findUnique({ where: { key: TOKEN_KEY } });
  if (typeof existing?.value === 'string' && existing.value) return existing.value;
  const token = randomBytes(24).toString('base64url');
  // A concurrent first call may win; whoever lost reads the stored value.
  await prisma.setting.createMany({
    data: [{ key: TOKEN_KEY, value: token }],
    skipDuplicates: true,
  });
  const row = await prisma.setting.findUniqueOrThrow({ where: { key: TOKEN_KEY } });
  return String(row.value);
}

export async function regenerateFeedToken(adminId: string): Promise<void> {
  const token = randomBytes(24).toString('base64url');
  await prisma.setting.upsert({
    where: { key: TOKEN_KEY },
    create: { key: TOKEN_KEY, value: token },
    update: { value: token },
  });
  // The audit trail records the fact, never the token itself.
  await writeAudit({
    adminUserId: adminId,
    action: 'feeds.token.regenerate',
    entityType: 'Setting',
  });
}

/** Constant-time comparison, so response time does not leak how much of a guess matched. */
export async function isValidFeedToken(given: string | null): Promise<boolean> {
  if (!given) return false;
  const expected = await getFeedToken();
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export async function loadFeedSwitches(): Promise<Record<FeedKind, boolean>> {
  const rows = await prisma.setting.findMany({
    where: { key: { in: FEED_KINDS.map(enabledKey) } },
  });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  // On unless explicitly switched off.
  return Object.fromEntries(
    FEED_KINDS.map((k) => [k, byKey.get(enabledKey(k)) !== false]),
  ) as Record<FeedKind, boolean>;
}

export async function setFeedEnabled(adminId: string, kind: FeedKind, enabled: boolean) {
  const key = enabledKey(kind);
  const before = (await loadFeedSwitches())[kind];
  await prisma.setting.upsert({
    where: { key },
    create: { key, value: enabled },
    update: { value: enabled },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'feeds.toggle',
    entityType: 'Setting',
    entityId: key,
    before: { enabled: before },
    after: { enabled },
  });
}

export async function loadLastFetches(): Promise<
  Record<FeedKind, Partial<Record<AppLocale, Date>>>
> {
  const keys = FEED_KINDS.flatMap((k) => LOCALES.map((l) => fetchedKey(k, l)));
  const rows = await prisma.setting.findMany({ where: { key: { in: keys } } });
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  const out = {} as Record<FeedKind, Partial<Record<AppLocale, Date>>>;
  for (const k of FEED_KINDS) {
    out[k] = {};
    for (const l of LOCALES) {
      const v = byKey.get(fetchedKey(k, l));
      if (typeof v === 'string') out[k][l] = new Date(v);
    }
  }
  return out;
}

async function recordFetch(kind: FeedKind, locale: AppLocale, now: Date) {
  const key = fetchedKey(kind, locale);
  const value = now.toISOString();
  await prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

// ───────────── Loading products ─────────────

const absolute = (siteUrl: string, url: string) =>
  /^https?:\/\//i.test(url) ? url : `${siteUrl}${url.startsWith('/') ? '' : '/'}${url}`;

/**
 * Active products in one language, in the feed's neutral shape. Hungarian and English list only
 * products that have their own text there; the Romanian fallback is never offered as another language.
 */
export async function loadFeedProducts(
  locale: AppLocale,
  now: Date = new Date(),
): Promise<FeedProduct[]> {
  const { siteUrl } = await getStoreInfo();
  const [rows, tree, ship] = await Promise.all([
    prisma.product.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { sku: 'asc' },
      include: {
        translations: true,
        images: { orderBy: { position: 'asc' } },
        categories: true,
        attributeValues: {
          where: { attribute: { key: { in: ['color', 'size', 'material'] } } },
          include: { attribute: true, option: { include: { translations: true } } },
        },
      },
    }),
    getCategoryTree(locale),
    prisma.shippingMethod.findFirst({ where: { enabled: true }, orderBy: { position: 'asc' } }),
  ]);
  const sales = await resolveSalePrices(
    rows.map((r) => r.id),
    locale,
    now,
  );

  const out: FeedProduct[] = [];
  for (const p of rows) {
    const own = p.translations.find((x) => x.locale === locale);
    if (locale !== 'ro' && !isTranslated(own)) continue;
    const t = pick(p.translations, locale);
    if (!t) continue;
    const available = availableQuantity(p.supplierStock, p.stockBuffer);
    if (available <= 0 && p.outOfStockBehavior === 'HIDE') continue;

    const attr = (key: string) => {
      const v = p.attributeValues.find((a) => a.attribute.key === key);
      return v?.option
        ? (pick(v.option.translations, locale)?.name ?? null)
        : (v?.valueText ?? null);
    };
    const primary = p.categories.find((c) => c.isPrimary) ?? p.categories[0];
    const trail = (primary && findTrailById(tree, primary.categoryId)) || [];
    const sale = sales.get(p.id);
    const salePrice = sale && sale.priceBani < p.priceBani ? sale.priceBani : null;

    out.push({
      id: p.id,
      sku: p.sku,
      mpn: p.manufacturerSku,
      gtin: null,
      brand: p.brand,
      name: t.name,
      description: t.descriptionLong || t.descriptionShort || '',
      url: `${siteUrl}${localizedPath(locale, '/p/[slug]', { slug: t.slug })}`,
      imageUrls: p.images.map((i) => absolute(siteUrl, i.url)),
      priceBani: p.priceBani,
      salePriceBani: salePrice,
      availability: available > 0 ? 'in_stock' : 'out_of_stock',
      categories: trail.map((c) => c.name),
      color: attr('color'),
      size: attr('size'),
      material: attr('material'),
      groupId: p.variantGroupId,
      weightKg: p.weightKg,
      shippingBani: ship?.priceBani ?? null,
      aiTitle: t.nameAi,
      aiDescription: t.descriptionAi && !!(t.descriptionLong || t.descriptionShort),
      deliveryDays: ship
        ? { min: ship.handlingDays + ship.minDays, max: ship.handlingDays + ship.maxDays }
        : null,
    });
  }
  return out;
}

// ───────────── Serving and the admin overview ─────────────

export async function renderFeedFor(
  kind: FeedKind,
  locale: AppLocale,
  now: Date = new Date(),
): Promise<string> {
  const [products, store] = await Promise.all([loadFeedProducts(locale, now), getStoreInfo()]);
  const { publishable } = splitPublishable(products);
  await recordFetch(kind, locale, now);
  return renderFeed(kind, publishable, {
    title: store.brandName,
    link: `${store.siteUrl}${localizedPath(locale, '/')}`,
    description: store.brandName,
    currency: 'RON',
  });
}

export type FeedOverview = {
  token: string;
  siteUrl: string;
  switches: Record<FeedKind, boolean>;
  lastFetch: Record<FeedKind, Partial<Record<AppLocale, Date>>>;
  /** Per language: products found, products that are published, and what keeps the others out or is worth fixing. */
  languages: Record<
    AppLocale,
    {
      total: number;
      published: number;
      problems: { sku: string; name: string; issues: FeedIssue[] }[];
    }
  >;
};

export async function loadFeedOverview(now: Date = new Date()): Promise<FeedOverview> {
  const [token, store, switches, lastFetch] = await Promise.all([
    getFeedToken(),
    getStoreInfo(),
    loadFeedSwitches(),
    loadLastFetches(),
  ]);
  const languages = {} as FeedOverview['languages'];
  for (const locale of LOCALES) {
    const products = await loadFeedProducts(locale, now);
    const { publishable, problems } = splitPublishable(products);
    languages[locale] = {
      total: products.length,
      published: publishable.length,
      problems: problems.map((p) => ({
        sku: p.product.sku,
        name: p.product.name,
        issues: p.issues,
      })),
    };
  }
  return { token, siteUrl: store.siteUrl, switches, lastFetch, languages };
}

export const feedUrl = (siteUrl: string, kind: FeedKind, locale: AppLocale, token: string) =>
  `${siteUrl}/api/feeds/${FEED_FILES[kind].file}?lang=${locale}&token=${encodeURIComponent(token)}`;
