import bcrypt from 'bcryptjs';
import { CATEGORY_SEED } from '../../src/data/categories';
import { STATIC_PAGE_KEYS, STATIC_PAGE_SLUGS, placeholderBody } from '../../src/data/static-pages';
import type { PrismaClient } from '../../src/generated/prisma/client';
import { slugify } from '../../src/lib/slug';
import {
  ATTRIBUTES,
  CATEGORY_ATTRIBUTES,
  COLORS,
  EXCHANGE_HUF_PER_RON,
  GROUPS,
  MATERIALS,
  type GroupDef,
  type VariantDef,
} from './catalog-data';
import { seedHomepage } from './homepage';
import { seedCoupons, seedPromotions } from './promotions';
import { seedOrders } from './orders';
import { seedReviews } from './reviews';

const LOCALES = ['ro', 'hu', 'en'] as const;
type Loc = (typeof LOCALES)[number];
const DAY = 86_400_000;

export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (!rows.length) return;
  const list = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
  await prisma.$executeRawUnsafe(`ALTER SEQUENCE "Order_number_seq" RESTART WITH 1001`);
}

export async function runSeed(
  prisma: PrismaClient,
  opts: { adminPassword?: string; now?: Date } = {},
): Promise<void> {
  const now = opts.now ?? new Date();
  await resetDatabase(prisma);

  await seedSettings(prisma, now);
  const attrIds = await seedAttributes(prisma);
  const categoryIds = await seedCategories(prisma, attrIds);
  await seedProducts(prisma, attrIds, categoryIds, now);
  await seedPages(prisma);
  await seedHomepage(prisma, now);
  await seedPromotions(prisma, now);
  await seedCoupons(prisma, now);
  await seedOrders(prisma, now);
  await seedReviews(prisma, now);
  await seedAdmin(prisma, opts.adminPassword ?? process.env.SEED_ADMIN_PASSWORD ?? 'ChangeMe!2026');
}

async function seedSettings(prisma: PrismaClient, now: Date) {
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  await prisma.setting.createMany({
    data: [
      { key: 'vat.mode', value: 'HU_SUBJECT_EXEMPT' },
      { key: 'vat.rateBps', value: 2100 },
      { key: 'pricing.marginPercent', value: 45 },
      { key: 'pricing.minMarginPercent', value: 20 },
      { key: 'pricing.rounding', value: '99' },
      { key: 'loyalty.enabled', value: true },
      { key: 'loyalty.earnBps', value: 200 },
      { key: 'loyalty.pointValueBani', value: 10 }, // 1 point = 0.10 RON
      { key: 'loyalty.minRedeemPoints', value: 100 },
      { key: 'loyalty.maxRedeemBps', value: 5000 }, // at most half of the cart in points
      { key: 'loyalty.holdDays', value: 14 },
      { key: 'loyalty.expiryMonths', value: 12 },
      { key: 'loyalty.registrationBonus', value: 0 },
      { key: 'seller.name', value: '[Numele vânzătorului]' }, // TODO(owner-decision): seller data, filled in the admin (S1.14)
      { key: 'seller.address', value: '[Adresa]' },
      { key: 'seller.taxId', value: '[Cod fiscal]' },
    ],
  });
  await prisma.exchangeRate.createMany({
    data: [
      { date: today, pair: 'HUF_RON', rate: 1 / EXCHANGE_HUF_PER_RON, source: 'manual' },
      { date: today, pair: 'EUR_RON', rate: 5.05, source: 'manual' },
      { date: today, pair: 'EUR_HUF', rate: 405, source: 'manual' },
    ],
  });
  const ship = await prisma.shippingMethod.create({
    data: {
      code: 'courier',
      priceBani: 1999,
      freeOverBani: 30000,
      codFeeBani: 999,
      minDays: 2,
      maxDays: 4,
      cutoffTime: '12:00',
      handlingDays: 1,
      position: 0,
    },
  });
  await prisma.shippingMethodTranslation.createMany({
    data: [
      {
        methodId: ship.id,
        locale: 'ro',
        name: 'Curier – 2–4 zile lucrătoare',
        description: 'Livrare prin curier în toată România',
      },
      {
        methodId: ship.id,
        locale: 'hu',
        name: 'Futár – 2–4 munkanap',
        description: 'Futárszolgálattal egész Romániában',
      },
      {
        methodId: ship.id,
        locale: 'en',
        name: 'Courier – 2–4 working days',
        description: 'Courier delivery across Romania',
      },
    ],
  });
  const card = await prisma.paymentOption.create({ data: { method: 'CARD', position: 0 } });
  const cod = await prisma.paymentOption.create({
    data: { method: 'COD', feeBani: 999, position: 1 },
  });
  await prisma.paymentOptionTranslation.createMany({
    data: [
      { optionId: card.id, locale: 'ro', name: 'Card bancar (Visa, Mastercard)' },
      { optionId: card.id, locale: 'hu', name: 'Bankkártya (Visa, Mastercard)' },
      { optionId: card.id, locale: 'en', name: 'Bank card (Visa, Mastercard)' },
      { optionId: cod.id, locale: 'ro', name: 'Ramburs (plata la livrare)' },
      { optionId: cod.id, locale: 'hu', name: 'Utánvét (fizetés átvételkor)' },
      { optionId: cod.id, locale: 'en', name: 'Cash on delivery' },
    ],
  });
  await prisma.airlineCabinSize.createMany({
    data: [
      // Placeholders as in design-terv p6; the real airline allowances are entered in the admin (S1.14).
      {
        airline: 'Compania aeriană A',
        bagType: 'cabină',
        maxHeightCm: 55,
        maxWidthCm: 40,
        maxDepthCm: 23,
        maxWeightKg: 10,
        position: 0,
      },
      {
        airline: 'Compania aeriană B',
        bagType: 'bagaj mic',
        maxHeightCm: 40,
        maxWidthCm: 30,
        maxDepthCm: 20,
        position: 1,
      },
    ],
  });
  await prisma.volumeDiscountTier.createMany({
    data: [
      { minCartBani: 30000, percentBps: 300 },
      { minCartBani: 40000, percentBps: 400 },
      { minCartBani: 50000, percentBps: 600 },
    ].map((t) => ({ ...t, enabled: false })), // off until configured (S2.3)
  });
  await prisma.supplier.create({ data: { code: 'zellia', name: 'Zellia Bag Store Kft.' } });
}

async function seedAttributes(prisma: PrismaClient): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  let position = 0;
  for (const a of ATTRIBUTES) {
    const created = await prisma.attribute.create({
      data: {
        key: a.key,
        type: a.type,
        unit: a.unit,
        filterable: a.filterable,
        isVariantAxis: a.variantAxis,
        productField: a.productField,
        position: position++,
        translations: { create: LOCALES.map((locale) => ({ locale, name: a.names[locale] })) },
      },
    });
    ids[a.key] = created.id;
  }
  // Options
  let pos = 0;
  for (const [key, c] of Object.entries(COLORS)) {
    const o = await prisma.attributeOption.create({
      data: {
        attributeId: ids.color!,
        key,
        colorHex: c.hex,
        position: pos++,
        translations: { create: LOCALES.map((locale) => ({ locale, name: c.names[locale] })) },
      },
    });
    ids[`color:${key}`] = o.id;
  }
  pos = 0;
  for (const [key, names] of Object.entries(MATERIALS)) {
    const o = await prisma.attributeOption.create({
      data: {
        attributeId: ids.material!,
        key,
        position: pos++,
        translations: { create: LOCALES.map((locale) => ({ locale, name: names[locale] })) },
      },
    });
    ids[`material:${key}`] = o.id;
  }
  const sizes = {
    S: ['S – 55 cm', 'S – 55 cm', 'S – 55 cm'],
    M: ['M – 65 cm', 'M – 65 cm', 'M – 65 cm'],
    L: ['L – 75 cm', 'L – 75 cm', 'L – 75 cm'],
  } as const;
  pos = 0;
  for (const [key, names] of Object.entries(sizes)) {
    const o = await prisma.attributeOption.create({
      data: {
        attributeId: ids.size!,
        key,
        position: pos++,
        translations: { create: LOCALES.map((locale, i) => ({ locale, name: names[i]! })) },
      },
    });
    ids[`size:${key}`] = o.id;
  }
  const yes = await prisma.attributeOption.create({
    data: {
      attributeId: ids['tsa-lock']!,
      key: 'yes',
      position: 0,
      translations: {
        create: [
          { locale: 'ro', name: 'Da' },
          { locale: 'hu', name: 'Igen' },
          { locale: 'en', name: 'Yes' },
        ],
      },
    },
  });
  ids['tsa-lock:yes'] = yes.id;
  return ids;
}

async function seedCategories(
  prisma: PrismaClient,
  attrIds: Record<string, string>,
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  const positions = new Map<string | null, number>();
  for (const c of CATEGORY_SEED) {
    const pos = positions.get(c.parent) ?? 0;
    positions.set(c.parent, pos + 1);
    const created = await prisma.category.create({
      data: {
        key: c.key,
        parentId: c.parent ? ids[c.parent]! : null,
        position: pos,
        enabled: c.enabled,
        showInMenu: c.enabled,
        sourcePath: c.sourcePath ?? null,
        translations: {
          create: LOCALES.map((locale) => ({
            locale,
            name: c.names[locale],
            slug: c.slugs[locale],
            description:
              locale === 'ro'
                ? `${c.names.ro} – modele noi, livrate în 2–4 zile lucrătoare în toată România.`
                : locale === 'hu'
                  ? `${c.names.hu} – új modellek, 2–4 munkanapos szállítással egész Romániában.`
                  : `${c.names.en} – new models, delivered in 2–4 working days across Romania.`,
          })),
        },
      },
    });
    ids[c.key] = created.id;
  }
  for (const [catKey, attrKeys] of Object.entries(CATEGORY_ATTRIBUTES)) {
    await prisma.categoryAttribute.createMany({
      data: attrKeys.map((k, i) => ({
        categoryId: ids[catKey]!,
        attributeId: attrIds[k]!,
        position: i,
      })),
    });
  }
  return ids;
}

function variantName(g: GroupDef, v: VariantDef, locale: Loc): string {
  const parts = [g.names[locale], COLORS[v.color].names[locale]];
  if (v.size) parts.push(v.size);
  return parts.join(' – ');
}

async function seedProducts(
  prisma: PrismaClient,
  attrIds: Record<string, string>,
  categoryIds: Record<string, string>,
  now: Date,
) {
  const supplier = await prisma.supplier.findUniqueOrThrow({ where: { code: 'zellia' } });
  const gpsr = {
    name: 'Zellia Bag Store Kft.',
    address: '[Adresa producătorului]',
    email: 'gpsr@example.com',
  }; // TODO(owner-decision): real GPSR data from the supplier

  for (const g of GROUPS) {
    const group = await prisma.variantGroup.create({
      data: { code: g.code, axes: g.variants.some((v) => v.size) ? ['color', 'size'] : ['color'] },
    });
    for (const v of g.variants) {
      const sku = [g.code, v.color.slice(0, 3).toUpperCase(), v.size].filter(Boolean).join('-');
      const net = Math.round(((v.priceBani / 100) * EXCHANGE_HUF_PER_RON * 0.55) / 10) * 10;
      const created = await prisma.product.create({
        data: {
          sku,
          manufacturerSku: `${g.code}-${v.color}`,
          brand: g.brand,
          status: 'ACTIVE',
          variantGroupId: group.id,
          priceBani: v.priceBani,
          compareAtPriceBani: v.compareAtBani ?? null,
          supplierId: supplier.id,
          supplierSku: `ZB-${sku}`,
          supplierProductId: `zb-${sku.toLowerCase()}`,
          supplierMappingOk: true,
          supplierPriceNetHuf: net,
          supplierPriceGrossHuf: Math.round(net * 1.27),
          supplierStock: v.stock,
          supplierStockSyncedAt: new Date(now.getTime() - 12 * 60_000),
          stockBuffer: 1,
          outOfStockBehavior: 'SHOW_SOLD_OUT',
          heightCm: v.dims?.[0] ?? null,
          widthCm: v.dims?.[1] ?? null,
          depthCm: v.dims?.[2] ?? null,
          weightKg: v.weightKg ?? null,
          volumeL: v.volumeL ?? null,
          gpsrManufacturerName: gpsr.name,
          gpsrManufacturerAddress: gpsr.address,
          gpsrManufacturerEmail: gpsr.email,
          isNewUntil: v.isNew ? new Date(now.getTime() + 30 * DAY) : null,
          publishedAt: new Date(now.getTime() - 60 * DAY),
          packaging: { create: g.packaging },
          translations: {
            create: LOCALES.map((locale) => {
              const name = variantName(g, v, locale);
              return {
                locale,
                name,
                slug: slugify(`${name}-${sku}`),
                descriptionShort: g.short[locale],
                descriptionLong: g.long[locale],
                seoTitle: name,
                seoDescription: g.short[locale],
                gpsrWarnings:
                  locale === 'ro'
                    ? 'Nu este jucărie. A se păstra departe de foc. Nu lăsați copiii nesupravegheați cu ambalajul din plastic.'
                    : locale === 'hu'
                      ? 'Nem játék. Tűztől távol tartandó. A műanyag csomagolást gyermekektől távol kell tartani.'
                      : 'Not a toy. Keep away from fire. Keep plastic packaging away from children.',
              };
            }),
          },
          images: {
            create: [1, 2, 3].map((n, i) => ({
              url: `/placeholders/${g.kind}-${n}.svg`,
              position: i,
              isOgImage: i === 0,
              translations: {
                create: LOCALES.map((locale) => ({
                  locale,
                  alt: `${variantName(g, v, locale)} (${n}/3)`,
                })),
              },
            })),
          },
          categories: {
            create: [
              { categoryId: categoryIds[g.category]!, isPrimary: true },
              ...(v.extraCategories ?? []).map((k) => ({
                categoryId: categoryIds[k]!,
                isPrimary: false,
              })),
            ],
          },
        },
      });

      const values: {
        attributeId: string;
        optionId?: string;
        valueText?: string;
        valueNumber?: number;
      }[] = [
        { attributeId: attrIds.color!, optionId: attrIds[`color:${v.color}`]! },
        { attributeId: attrIds.material!, optionId: attrIds[`material:${g.material}`]! },
      ];
      if (v.size) values.push({ attributeId: attrIds.size!, optionId: attrIds[`size:${v.size}`]! });
      if (g.extra?.wheels)
        values.push({ attributeId: attrIds.wheels!, valueText: '4 roți duble, 360°' });
      if (g.extra?.tsa)
        values.push({ attributeId: attrIds['tsa-lock']!, optionId: attrIds['tsa-lock:yes']! });
      if (g.extra?.strapCm)
        values.push({ attributeId: attrIds['strap-length']!, valueNumber: g.extra.strapCm });
      if (g.extra?.laptopInch)
        values.push({
          attributeId: attrIds['laptop-compartment']!,
          valueNumber: g.extra.laptopInch,
        });
      await prisma.productAttributeValue.createMany({
        data: values.map((x) => ({ productId: created.id, ...x })),
      });

      // Price history for the Omnibus "lowest price in the last 30 days" display.
      const history = [
        {
          priceBani: v.compareAtBani ?? v.priceBani,
          compareAtPriceBani: null as number | null,
          at: now.getTime() - 90 * DAY,
        },
      ];
      if (v.compareAtBani)
        history.push({
          priceBani: v.priceBani,
          compareAtPriceBani: v.compareAtBani,
          at: now.getTime() - 10 * DAY,
        });
      await prisma.priceHistory.createMany({
        data: history.map((h) => ({
          productId: created.id,
          priceBani: h.priceBani,
          compareAtPriceBani: h.compareAtPriceBani,
          effectiveFrom: new Date(h.at),
          source: 'seed',
        })),
      });
    }
  }
}

async function seedPages(prisma: PrismaClient) {
  const titles: Record<string, Record<Loc, string>> = {
    terms: {
      ro: 'Termeni și condiții',
      hu: 'Általános szerződési feltételek',
      en: 'Terms and conditions',
    },
    privacy: {
      ro: 'Politica de confidențialitate',
      hu: 'Adatkezelési tájékoztató',
      en: 'Privacy policy',
    },
    cookies: { ro: 'Politica cookies', hu: 'Cookie-szabályzat', en: 'Cookie policy' },
    delivery: { ro: 'Livrare și plată', hu: 'Szállítás és fizetés', en: 'Delivery and payment' },
    returns: {
      ro: 'Retur și rambursare',
      hu: 'Visszaküldés és visszatérítés',
      en: 'Returns and refunds',
    },
    withdrawal: { ro: 'Formular de retragere', hu: 'Elállási nyilatkozat', en: 'Withdrawal form' },
    contact: { ro: 'Contact', hu: 'Kapcsolat', en: 'Contact' },
    about: { ro: 'Despre noi', hu: 'Rólunk', en: 'About us' },
  };
  for (const key of STATIC_PAGE_KEYS) {
    const page = await prisma.page.create({ data: { key } });
    await prisma.pageTranslation.createMany({
      data: LOCALES.map((locale) => ({
        pageId: page.id,
        locale,
        slug: STATIC_PAGE_SLUGS[key][locale],
        title: titles[key]![locale],
        // Legal text is never generated: placeholder only (AGENTS.md).
        body: placeholderBody(key),
      })),
    });
  }
}

async function seedAdmin(prisma: PrismaClient, password: string) {
  await prisma.adminUser.create({
    data: {
      email: process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com',
      name: 'Admin',
      passwordHash: await bcrypt.hash(password, 12),
      role: 'OWNER',
      locale: 'hu',
    },
  });
}
