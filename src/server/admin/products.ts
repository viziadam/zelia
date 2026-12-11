import type { Prisma } from '@/generated/prisma/client';
import { roundPrice, type Rounding } from '@/domain/margin';
import {
  PRODUCT_LOCALES,
  formatBaniInput,
  type ProductData,
  type ProductFormInput,
  type ProductLocale,
  type ProductStatusValue,
} from '@/domain/product-form';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { deleteUploadByUrl, saveImage, sniffImage, MAX_IMAGE_BYTES } from '@/server/files';

// ───────────── List ─────────────

export type ProductListFilters = {
  q?: string;
  status?: ProductStatusValue | 'all';
  categoryId?: string;
  stock?: 'all' | 'in' | 'out' | 'low';
  sort?: 'updated' | 'name' | 'sku' | 'price_asc' | 'price_desc' | 'stock';
  page?: number;
  pageSize?: number;
};

export type ProductListRow = {
  id: string;
  sku: string;
  name: string;
  brand: string;
  imageUrl: string | null;
  status: ProductStatusValue;
  priceBani: number;
  compareAtPriceBani: number | null;
  supplierStock: number;
  stockBuffer: number;
  variantGroupCode: string | null;
  categoryName: string | null;
  supplierSyncedAt: Date | null;
  updatedAt: Date;
};

const LOW_STOCK = 3;

export async function listProducts(f: ProductListFilters = {}) {
  const pageSize = Math.min(100, Math.max(5, f.pageSize ?? 25));
  const page = Math.max(1, Math.trunc(f.page ?? 1) || 1);
  const q = f.q?.trim();
  const where: Prisma.ProductWhereInput = {
    ...(f.status && f.status !== 'all' ? { status: f.status } : {}),
    ...(f.categoryId ? { categories: { some: { categoryId: f.categoryId } } } : {}),
    ...(q
      ? {
          OR: [
            { sku: { contains: q, mode: 'insensitive' } },
            { brand: { contains: q, mode: 'insensitive' } },
            { manufacturerSku: { contains: q, mode: 'insensitive' } },
            { translations: { some: { name: { contains: q, mode: 'insensitive' } } } },
          ],
        }
      : {}),
    ...(f.stock === 'in' ? { supplierStock: { gt: 0 } } : {}),
    ...(f.stock === 'out' ? { supplierStock: { lte: 0 } } : {}),
    ...(f.stock === 'low' ? { supplierStock: { gt: 0, lte: LOW_STOCK } } : {}),
  };
  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    f.sort === 'sku'
      ? [{ sku: 'asc' }]
      : f.sort === 'price_asc'
        ? [{ priceBani: 'asc' }]
        : f.sort === 'price_desc'
          ? [{ priceBani: 'desc' }]
          : f.sort === 'stock'
            ? [{ supplierStock: 'asc' }]
            : [{ updatedAt: 'desc' }];

  const [total, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: f.sort === 'name' ? [{ sku: 'asc' }] : orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        translations: { where: { locale: 'ro' }, select: { name: true } },
        images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } },
        variantGroup: { select: { code: true } },
        categories: {
          where: { isPrimary: true },
          take: 1,
          select: { category: { select: { translations: { where: { locale: 'ro' } } } } },
        },
      },
    }),
  ]);
  const items: ProductListRow[] = rows.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.translations[0]?.name ?? p.sku,
    brand: p.brand,
    imageUrl: p.images[0]?.url ?? null,
    status: p.status,
    priceBani: p.priceBani,
    compareAtPriceBani: p.compareAtPriceBani,
    supplierStock: p.supplierStock,
    stockBuffer: p.stockBuffer,
    variantGroupCode: p.variantGroup?.code ?? null,
    categoryName: p.categories[0]?.category.translations[0]?.name ?? null,
    supplierSyncedAt: p.supplierStockSyncedAt,
    updatedAt: p.updatedAt,
  }));
  if (f.sort === 'name') items.sort((a, b) => a.name.localeCompare(b.name, 'ro'));
  return { items, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

// ───────────── Edit form data ─────────────

export type ProductEditData = {
  id: string;
  form: ProductFormInput;
  images: { id: string; url: string; alt: string; position: number }[];
  supplierStock: number;
  supplierStockSyncedAt: Date | null;
  createdAt: Date;
};

const s = (v: string | number | null | undefined) => (v == null ? '' : String(v));
const money = formatBaniInput;

export function emptyProductForm(): ProductFormInput {
  const t = () => ({
    name: '',
    slug: '',
    descriptionShort: '',
    descriptionLong: '',
    seoTitle: '',
    seoDescription: '',
    gpsrWarnings: '',
  });
  return {
    sku: '',
    manufacturerSku: '',
    brand: '',
    status: 'DRAFT',
    variantGroupCode: '',
    categoryIds: [],
    primaryCategoryId: '',
    translations: { ro: t(), hu: t(), en: t() },
    price: '',
    compareAtPrice: '',
    marginPercentOverride: '',
    minMarginPercentOverride: '',
    supplierId: '',
    supplierSku: '',
    supplierProductId: '',
    supplierUrl: '',
    supplierPriceNetHuf: '',
    supplierPriceGrossHuf: '',
    stockBuffer: '0',
    outOfStockBehavior: 'SHOW_SOLD_OUT',
    heightCm: '',
    widthCm: '',
    depthCm: '',
    weightKg: '',
    volumeL: '',
    gpsrManufacturerName: '',
    gpsrManufacturerAddress: '',
    gpsrManufacturerEmail: '',
    seoCanonical: '',
    packaging: [],
    attributes: {},
  };
}

export async function getProductForEdit(id: string): Promise<ProductEditData | null> {
  const p = await prisma.product.findUnique({
    where: { id },
    include: {
      translations: true,
      images: {
        orderBy: { position: 'asc' },
        include: { translations: { where: { locale: 'ro' } } },
      },
      categories: true,
      packaging: { orderBy: { id: 'asc' } },
      attributeValues: true,
      variantGroup: { select: { code: true } },
    },
  });
  if (!p) return null;
  const form = emptyProductForm();
  for (const locale of PRODUCT_LOCALES) {
    const t = p.translations.find((x) => x.locale === locale);
    if (t) {
      form.translations[locale] = {
        name: t.name,
        slug: t.slug,
        descriptionShort: s(t.descriptionShort),
        descriptionLong: s(t.descriptionLong),
        seoTitle: s(t.seoTitle),
        seoDescription: s(t.seoDescription),
        gpsrWarnings: s(t.gpsrWarnings),
      };
    }
  }
  const attributes: ProductFormInput['attributes'] = {};
  for (const v of p.attributeValues) {
    const a = (attributes[v.attributeId] ??= { optionIds: [], text: '', number: '' });
    if (v.optionId) a.optionIds.push(v.optionId);
    if (v.valueText != null) a.text = v.valueText;
    if (v.valueNumber != null) a.number = String(v.valueNumber);
  }
  Object.assign(form, {
    sku: p.sku,
    manufacturerSku: s(p.manufacturerSku),
    brand: p.brand,
    status: p.status,
    variantGroupCode: p.variantGroup?.code ?? '',
    categoryIds: p.categories.map((c) => c.categoryId),
    primaryCategoryId: p.categories.find((c) => c.isPrimary)?.categoryId ?? '',
    price: money(p.priceBani),
    compareAtPrice: money(p.compareAtPriceBani),
    marginPercentOverride: s(p.marginPercentOverride),
    minMarginPercentOverride: s(p.minMarginPercentOverride),
    supplierId: s(p.supplierId),
    supplierSku: s(p.supplierSku),
    supplierProductId: s(p.supplierProductId),
    supplierUrl: s(p.supplierUrl),
    supplierPriceNetHuf: s(p.supplierPriceNetHuf),
    supplierPriceGrossHuf: s(p.supplierPriceGrossHuf),
    stockBuffer: s(p.stockBuffer),
    outOfStockBehavior: p.outOfStockBehavior,
    heightCm: s(p.heightCm),
    widthCm: s(p.widthCm),
    depthCm: s(p.depthCm),
    weightKg: s(p.weightKg),
    volumeL: s(p.volumeL),
    gpsrManufacturerName: s(p.gpsrManufacturerName),
    gpsrManufacturerAddress: s(p.gpsrManufacturerAddress),
    gpsrManufacturerEmail: s(p.gpsrManufacturerEmail),
    seoCanonical: s(p.seoCanonical),
    packaging: p.packaging.map((x) => ({ material: x.material, grams: String(x.grams) })),
    attributes,
  } satisfies Partial<ProductFormInput>);
  return {
    id: p.id,
    form,
    images: p.images.map((i) => ({
      id: i.id,
      url: i.url,
      alt: i.translations[0]?.alt ?? '',
      position: i.position,
    })),
    supplierStock: p.supplierStock,
    supplierStockSyncedAt: p.supplierStockSyncedAt,
    createdAt: p.createdAt,
  };
}

// ───────────── Save ─────────────

export type SaveFailure =
  | { code: 'sku_taken' }
  | { code: 'slug_taken'; locale: ProductLocale }
  | { code: 'not_found' }
  | { code: 'bad_reference' };
export type SaveResult = { ok: true; id: string } | ({ ok: false } & SaveFailure);

class Fail extends Error {
  constructor(readonly failure: SaveFailure) {
    super(failure.code);
  }
}

/** Creates (id null) or updates a product with all its parts in one transaction. */
export async function saveProduct(
  adminId: string,
  id: string | null,
  d: ProductData,
): Promise<SaveResult> {
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      const existing = id
        ? await tx.product.findUnique({
            where: { id },
            select: {
              id: true,
              priceBani: true,
              compareAtPriceBani: true,
              status: true,
              publishedAt: true,
            },
          })
        : null;
      if (id && !existing) throw new Fail({ code: 'not_found' });

      const skuOwner = await tx.product.findUnique({ where: { sku: d.sku }, select: { id: true } });
      if (skuOwner && skuOwner.id !== id) throw new Fail({ code: 'sku_taken' });
      for (const locale of PRODUCT_LOCALES) {
        const t = d.translations[locale];
        if (!t) continue;
        const clash = await tx.productTranslation.findUnique({
          where: { locale_slug: { locale, slug: t.slug } },
          select: { productId: true },
        });
        if (clash && clash.productId !== id) throw new Fail({ code: 'slug_taken', locale });
      }

      // references must exist (the form could be stale or forged)
      if (d.categoryIds.length) {
        const n = await tx.category.count({ where: { id: { in: d.categoryIds } } });
        if (n !== d.categoryIds.length) throw new Fail({ code: 'bad_reference' });
      }
      if (d.supplierId && !(await tx.supplier.findUnique({ where: { id: d.supplierId } }))) {
        throw new Fail({ code: 'bad_reference' });
      }
      const attrIds = Object.keys(d.attributes);
      const attributes = attrIds.length
        ? await tx.attribute.findMany({
            where: { id: { in: attrIds } },
            include: { options: { select: { id: true } } },
          })
        : [];
      if (attributes.length !== attrIds.length) throw new Fail({ code: 'bad_reference' });
      for (const a of attributes) {
        const given = d.attributes[a.id]!;
        const valid = new Set(a.options.map((o) => o.id));
        if (given.optionIds.some((o) => !valid.has(o))) throw new Fail({ code: 'bad_reference' });
      }

      let variantGroupId: string | null = null;
      if (d.variantGroupCode) {
        variantGroupId = (
          await tx.variantGroup.upsert({
            where: { code: d.variantGroupCode },
            create: { code: d.variantGroupCode, axes: ['color', 'size'] },
            update: {},
          })
        ).id;
      }

      const scalar = {
        sku: d.sku,
        manufacturerSku: d.manufacturerSku,
        brand: d.brand,
        status: d.status,
        variantGroupId,
        priceBani: d.priceBani,
        compareAtPriceBani: d.compareAtPriceBani,
        marginPercentOverride: d.marginPercentOverride,
        minMarginPercentOverride: d.minMarginPercentOverride,
        supplierId: d.supplierId,
        supplierSku: d.supplierSku,
        supplierProductId: d.supplierProductId,
        supplierUrl: d.supplierUrl,
        supplierPriceNetHuf: d.supplierPriceNetHuf,
        supplierPriceGrossHuf: d.supplierPriceGrossHuf,
        stockBuffer: d.stockBuffer,
        outOfStockBehavior: d.outOfStockBehavior,
        heightCm: d.heightCm,
        widthCm: d.widthCm,
        depthCm: d.depthCm,
        weightKg: d.weightKg,
        volumeL: d.volumeL,
        gpsrManufacturerName: d.gpsrManufacturerName,
        gpsrManufacturerAddress: d.gpsrManufacturerAddress,
        gpsrManufacturerEmail: d.gpsrManufacturerEmail,
        seoCanonical: d.seoCanonical,
        publishedAt:
          d.status === 'ACTIVE' && !existing?.publishedAt
            ? new Date()
            : (existing?.publishedAt ?? null),
      };
      const product = existing
        ? await tx.product.update({ where: { id: existing.id }, data: scalar })
        : await tx.product.create({ data: scalar });

      for (const locale of PRODUCT_LOCALES) {
        const t = d.translations[locale];
        if (t) {
          await tx.productTranslation.upsert({
            where: { productId_locale: { productId: product.id, locale } },
            create: { productId: product.id, locale, ...t },
            update: t,
          });
        } else {
          await tx.productTranslation.deleteMany({ where: { productId: product.id, locale } });
        }
      }

      await tx.productCategory.deleteMany({ where: { productId: product.id } });
      if (d.categoryIds.length) {
        await tx.productCategory.createMany({
          data: d.categoryIds.map((categoryId) => ({
            productId: product.id,
            categoryId,
            isPrimary: categoryId === d.primaryCategoryId,
          })),
        });
      }
      await tx.productPackaging.deleteMany({ where: { productId: product.id } });
      if (d.packaging.length) {
        await tx.productPackaging.createMany({
          data: d.packaging.map((p) => ({ productId: product.id, ...p })),
        });
      }
      await tx.productAttributeValue.deleteMany({ where: { productId: product.id } });
      const valueRows: Prisma.ProductAttributeValueCreateManyInput[] = [];
      for (const a of attributes) {
        const given = d.attributes[a.id]!;
        if (given.optionIds.length) {
          for (const optionId of given.optionIds)
            valueRows.push({ productId: product.id, attributeId: a.id, optionId });
        } else {
          valueRows.push({
            productId: product.id,
            attributeId: a.id,
            valueText: given.text,
            valueNumber: given.number,
          });
        }
      }
      if (valueRows.length) await tx.productAttributeValue.createMany({ data: valueRows });

      // The Omnibus "lowest price in 30 days" needs every price the shop has shown.
      if (
        !existing ||
        existing.priceBani !== d.priceBani ||
        existing.compareAtPriceBani !== d.compareAtPriceBani
      ) {
        await tx.priceHistory.create({
          data: {
            productId: product.id,
            priceBani: d.priceBani,
            compareAtPriceBani: d.compareAtPriceBani,
            source: 'admin',
          },
        });
      }
      return product.id;
    });
    await writeAudit({
      adminUserId: adminId,
      action: id ? 'product.update' : 'product.create',
      entityType: 'Product',
      entityId: savedId,
      after: { sku: d.sku, status: d.status, priceBani: d.priceBani },
    });
    return { ok: true, id: savedId };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, ...e.failure };
    // Two admins saving the same SKU/slug at once pass the checks above; the unique index decides.
    if ((e as { code?: string }).code === 'P2002') {
      const target = JSON.stringify((e as { meta?: unknown }).meta ?? '');
      return target.includes('sku')
        ? { ok: false, code: 'sku_taken' }
        : { ok: false, code: 'slug_taken', locale: 'ro' };
    }
    throw e;
  }
}

// ───────────── Images ─────────────

export type ImageResult =
  { ok: true } | { ok: false; code: 'not_found' | 'not_image' | 'too_large' };

export async function addProductImage(
  adminId: string,
  productId: string,
  bytes: Uint8Array,
  alt: string,
): Promise<ImageResult> {
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, code: 'too_large' };
  const kind = sniffImage(bytes);
  if (!kind) return { ok: false, code: 'not_image' };
  const product = await prisma.product.findUnique({
    where: { id: productId },
    select: { id: true },
  });
  if (!product) return { ok: false, code: 'not_found' };
  const url = await saveImage('products', bytes, kind);
  const last = await prisma.productImage.findFirst({
    where: { productId },
    orderBy: { position: 'desc' },
    select: { position: true },
  });
  const image = await prisma.productImage.create({
    data: {
      productId,
      url,
      position: (last?.position ?? -1) + 1,
      ...(alt.trim()
        ? { translations: { create: { locale: 'ro', alt: alt.trim().slice(0, 200) } } }
        : {}),
    },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'product.image.add',
    entityType: 'Product',
    entityId: productId,
    after: { imageId: image.id },
  });
  return { ok: true };
}

export async function removeProductImage(adminId: string, imageId: string): Promise<boolean> {
  const image = await prisma.productImage.findUnique({ where: { id: imageId } });
  if (!image) return false;
  await prisma.productImage.delete({ where: { id: imageId } });
  await deleteUploadByUrl(image.url);
  await normalizePositions(image.productId);
  await writeAudit({
    adminUserId: adminId,
    action: 'product.image.remove',
    entityType: 'Product',
    entityId: image.productId,
    before: { imageId },
  });
  return true;
}

async function normalizePositions(productId: string) {
  const rows = await prisma.productImage.findMany({
    where: { productId },
    orderBy: { position: 'asc' },
    select: { id: true },
  });
  await prisma.$transaction(
    rows.map((r, i) => prisma.productImage.update({ where: { id: r.id }, data: { position: i } })),
  );
}

/** Applies a new order given as the full list of the product's image ids; the first becomes the main image. */
export async function reorderProductImages(
  adminId: string,
  productId: string,
  orderedIds: string[],
): Promise<boolean> {
  const rows = await prisma.productImage.findMany({ where: { productId }, select: { id: true } });
  const have = new Set(rows.map((r) => r.id));
  if (orderedIds.length !== have.size || orderedIds.some((i) => !have.has(i))) return false;
  await prisma.$transaction(
    orderedIds.map((id, i) => prisma.productImage.update({ where: { id }, data: { position: i } })),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'product.image.reorder',
    entityType: 'Product',
    entityId: productId,
  });
  return true;
}

export async function setImageAlt(imageId: string, alt: string): Promise<boolean> {
  const image = await prisma.productImage.findUnique({
    where: { id: imageId },
    select: { id: true },
  });
  if (!image) return false;
  const text = alt.trim().slice(0, 200);
  if (!text) await prisma.productImageTranslation.deleteMany({ where: { imageId, locale: 'ro' } });
  else
    await prisma.productImageTranslation.upsert({
      where: { imageId_locale: { imageId, locale: 'ro' } },
      create: { imageId, locale: 'ro', alt: text },
      update: { alt: text },
    });
  return true;
}

// ───────────── Bulk actions ─────────────

export type BulkAction =
  | { type: 'status'; status: ProductStatusValue }
  | { type: 'price_percent'; percent: number; rounding: Rounding }
  | { type: 'add_category'; categoryId: string };

export const MAX_BULK = 500;

export async function bulkUpdateProducts(
  adminId: string,
  ids: string[],
  action: BulkAction,
): Promise<{ ok: true; changed: number } | { ok: false; code: 'invalid' }> {
  const unique = [...new Set(ids)].slice(0, MAX_BULK);
  if (!unique.length) return { ok: false, code: 'invalid' };
  let changed = 0;

  if (action.type === 'status') {
    if (!['DRAFT', 'ACTIVE', 'ARCHIVED'].includes(action.status))
      return { ok: false, code: 'invalid' };
    const r = await prisma.product.updateMany({
      where: { id: { in: unique } },
      data: { status: action.status },
    });
    if (action.status === 'ACTIVE') {
      await prisma.product.updateMany({
        where: { id: { in: unique }, publishedAt: null },
        data: { publishedAt: new Date() },
      });
    }
    changed = r.count;
  } else if (action.type === 'price_percent') {
    const pct = action.percent;
    if (!Number.isInteger(pct) || pct < -90 || pct > 500 || pct === 0)
      return { ok: false, code: 'invalid' };
    const products = await prisma.product.findMany({
      where: { id: { in: unique } },
      select: { id: true, priceBani: true, compareAtPriceBani: true },
    });
    await prisma.$transaction(async (tx) => {
      for (const p of products) {
        const next = Math.max(
          100,
          roundPrice(Math.round((p.priceBani * (100 + pct)) / 100), action.rounding),
        );
        if (next === p.priceBani) continue;
        // a compare-at price that is no longer above the new price would be misleading
        const compare =
          p.compareAtPriceBani != null && p.compareAtPriceBani > next ? p.compareAtPriceBani : null;
        await tx.product.update({
          where: { id: p.id },
          data: { priceBani: next, compareAtPriceBani: compare },
        });
        await tx.priceHistory.create({
          data: { productId: p.id, priceBani: next, compareAtPriceBani: compare, source: 'bulk' },
        });
        changed++;
      }
    });
  } else if (action.type === 'add_category') {
    const category = await prisma.category.findUnique({ where: { id: action.categoryId } });
    if (!category) return { ok: false, code: 'invalid' };
    const r = await prisma.productCategory.createMany({
      data: unique.map((productId) => ({ productId, categoryId: category.id })),
      skipDuplicates: true,
    });
    changed = r.count;
  } else {
    return { ok: false, code: 'invalid' };
  }
  await writeAudit({
    adminUserId: adminId,
    action: `product.bulk.${action.type}`,
    entityType: 'Product',
    after: { count: unique.length, changed, action },
  });
  return { ok: true, changed };
}

// ───────────── Reference data for the editor ─────────────

export async function getEditorReferences() {
  const [categories, attributes, suppliers] = await Promise.all([
    prisma.category.findMany({
      orderBy: [{ position: 'asc' }],
      include: { translations: { where: { locale: 'ro' } } },
    }),
    prisma.attribute.findMany({
      where: { productField: null },
      orderBy: { position: 'asc' },
      include: {
        translations: true,
        options: {
          orderBy: { position: 'asc' },
          include: { translations: true },
        },
      },
    }),
    prisma.supplier.findMany({ orderBy: { name: 'asc' } }),
  ]);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const label = (id: string): string => {
    const c = byId.get(id);
    if (!c) return '';
    const own = c.translations[0]?.name ?? c.key;
    return c.parentId ? `${label(c.parentId)} › ${own}` : own;
  };
  return {
    categories: categories
      .map((c) => ({ id: c.id, label: label(c.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ro')),
    attributes: attributes.map((a) => ({
      id: a.id,
      key: a.key,
      type: a.type as 'TEXT' | 'NUMBER' | 'SELECT' | 'COLOR',
      unit: a.unit,
      names: Object.fromEntries(a.translations.map((t) => [t.locale, t.name])) as Record<
        string,
        string
      >,
      options: a.options.map((o) => ({
        id: o.id,
        names: Object.fromEntries(o.translations.map((t) => [t.locale, t.name])) as Record<
          string,
          string
        >,
      })),
    })),
    suppliers: suppliers.map((x) => ({ id: x.id, name: x.name })),
  };
}
