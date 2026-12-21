import type { Prisma } from '@/generated/prisma/client';
import {
  canMove,
  emptyCategoryForm,
  reorderSiblings,
  type CategoryData,
  type CategoryFormInput,
} from '@/domain/category-form';
import { PRODUCT_LOCALES, type ProductLocale } from '@/domain/product-form';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { MAX_IMAGE_BYTES, deleteUploadByUrl, saveImage, sniffImage } from '@/server/files';

export type CategoryRow = {
  id: string;
  key: string;
  parentId: string | null;
  position: number;
  enabled: boolean;
  showInMenu: boolean;
  name: string;
  /** Languages that have their own translation (others fall back to Romanian). */
  locales: ProductLocale[];
  productCount: number;
};

/** All categories as flat rows, in tree order within each parent. The UI builds the tree. */
export async function listCategoryRows(): Promise<CategoryRow[]> {
  const rows = await prisma.category.findMany({
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
    include: {
      translations: { select: { locale: true, name: true } },
      _count: { select: { products: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    key: r.key,
    parentId: r.parentId,
    position: r.position,
    enabled: r.enabled,
    showInMenu: r.showInMenu,
    name: r.translations.find((t) => t.locale === 'ro')?.name ?? r.key,
    locales: r.translations.map((t) => t.locale),
    productCount: r._count.products,
  }));
}

export type CategoryEditData = {
  id: string;
  form: CategoryFormInput;
  imageUrl: string | null;
  childCount: number;
  productCount: number;
};

export async function getCategoryForEdit(id: string): Promise<CategoryEditData | null> {
  const c = await prisma.category.findUnique({
    where: { id },
    include: {
      translations: true,
      attributes: { orderBy: { position: 'asc' } },
      _count: { select: { children: true, products: true } },
    },
  });
  if (!c) return null;
  const form = emptyCategoryForm();
  form.key = c.key;
  form.parentId = c.parentId ?? '';
  form.enabled = c.enabled;
  form.showInMenu = c.showInMenu;
  form.attributeIds = c.attributes.map((a) => a.attributeId);
  form.relatedCategoryIds = c.relatedCategoryIds;
  for (const l of PRODUCT_LOCALES) {
    const t = c.translations.find((x) => x.locale === l);
    if (t)
      form.translations[l] = {
        name: t.name,
        slug: t.slug,
        description: t.description ?? '',
        seoTitle: t.seoTitle ?? '',
        seoDescription: t.seoDescription ?? '',
        categoryBottomText: t.categoryBottomText ?? '',
        popularSearches: t.popularSearches.join('\n'),
      };
  }
  return {
    id: c.id,
    form,
    imageUrl: c.imageUrl,
    childCount: c._count.children,
    productCount: c._count.products,
  };
}

export type CategoryFailure =
  | { code: 'key_taken' }
  | { code: 'slug_taken'; locale: ProductLocale }
  | { code: 'not_found' }
  | { code: 'cycle' }
  | { code: 'too_deep' }
  | { code: 'bad_reference' };
export type CategorySaveResult = { ok: true; id: string } | ({ ok: false } & CategoryFailure);

class Fail extends Error {
  constructor(readonly failure: CategoryFailure) {
    super(failure.code);
  }
}

/** A slug must be unique among the siblings (same parent) per language, because URLs are slug paths. */
async function slugClash(
  db: Prisma.TransactionClient,
  parentId: string | null,
  selfId: string | null,
  translations: Partial<Record<ProductLocale, { slug: string } | null>>,
): Promise<ProductLocale | null> {
  for (const locale of PRODUCT_LOCALES) {
    const t = translations[locale];
    if (!t) continue;
    const other = await db.categoryTranslation.findFirst({
      where: {
        locale,
        slug: t.slug,
        category: { parentId, ...(selfId ? { id: { not: selfId } } : {}) },
      },
      select: { id: true },
    });
    if (other) return locale;
  }
  return null;
}

const nodes = (db: Prisma.TransactionClient) =>
  db.category.findMany({ select: { id: true, parentId: true } });

export async function saveCategory(
  adminId: string,
  id: string | null,
  d: CategoryData,
): Promise<CategorySaveResult> {
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      const existing = id
        ? await tx.category.findUnique({ where: { id }, select: { id: true, parentId: true } })
        : null;
      if (id && !existing) throw new Fail({ code: 'not_found' });

      const keyOwner = await tx.category.findUnique({
        where: { key: d.key },
        select: { id: true },
      });
      if (keyOwner && keyOwner.id !== id) throw new Fail({ code: 'key_taken' });

      const all = await nodes(tx);
      if (d.parentId && !all.some((n) => n.id === d.parentId))
        throw new Fail({ code: 'bad_reference' });
      if (existing) {
        const verdict = canMove(all, existing.id, d.parentId);
        if (verdict !== 'ok')
          throw new Fail({ code: verdict === 'not_found' ? 'not_found' : verdict });
      } else {
        const probe = [...all, { id: '__new__', parentId: d.parentId }];
        const verdict = canMove(probe, '__new__', d.parentId);
        if (verdict !== 'ok')
          throw new Fail({ code: verdict === 'not_found' ? 'bad_reference' : verdict });
      }
      const clash = await slugClash(tx, d.parentId, id, d.translations);
      if (clash) throw new Fail({ code: 'slug_taken', locale: clash });

      if (d.relatedCategoryIds.length) {
        const n = await tx.category.count({ where: { id: { in: d.relatedCategoryIds } } });
        if (n !== d.relatedCategoryIds.length || (id && d.relatedCategoryIds.includes(id)))
          throw new Fail({ code: 'bad_reference' });
      }
      if (d.attributeIds.length) {
        const n = await tx.attribute.count({ where: { id: { in: d.attributeIds } } });
        if (n !== d.attributeIds.length) throw new Fail({ code: 'bad_reference' });
      }

      const parentChanged = !existing || existing.parentId !== d.parentId;
      const position = parentChanged
        ? ((
            await tx.category.aggregate({
              where: { parentId: d.parentId },
              _max: { position: true },
            })
          )._max.position ?? -1) + 1
        : undefined;
      const scalar = {
        key: d.key,
        parentId: d.parentId,
        enabled: d.enabled,
        showInMenu: d.showInMenu,
        relatedCategoryIds: d.relatedCategoryIds,
        ...(position !== undefined ? { position } : {}),
      };
      const category = existing
        ? await tx.category.update({ where: { id: existing.id }, data: scalar })
        : await tx.category.create({ data: scalar });

      for (const locale of PRODUCT_LOCALES) {
        const t = d.translations[locale];
        if (t) {
          await tx.categoryTranslation.upsert({
            where: { categoryId_locale: { categoryId: category.id, locale } },
            create: { categoryId: category.id, locale, ...t },
            update: t,
          });
        } else if (locale !== 'ro') {
          await tx.categoryTranslation.deleteMany({ where: { categoryId: category.id, locale } });
        }
      }
      await tx.categoryAttribute.deleteMany({ where: { categoryId: category.id } });
      if (d.attributeIds.length) {
        await tx.categoryAttribute.createMany({
          data: d.attributeIds.map((attributeId, position) => ({
            categoryId: category.id,
            attributeId,
            position,
          })),
        });
      }
      return category.id;
    });
    await writeAudit({
      adminUserId: adminId,
      action: id ? 'category.update' : 'category.create',
      entityType: 'Category',
      entityId: savedId,
      after: { key: d.key, parentId: d.parentId, enabled: d.enabled },
    });
    return { ok: true, id: savedId };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, ...e.failure };
    if ((e as { code?: string }).code === 'P2002') return { ok: false, code: 'key_taken' };
    throw e;
  }
}

/** Moves a category under `parentId` (null = top level) at `index` among its new siblings. */
export async function moveCategory(
  adminId: string,
  id: string,
  parentId: string | null,
  index: number,
): Promise<{ ok: true } | ({ ok: false } & CategoryFailure)> {
  try {
    await prisma.$transaction(async (tx) => {
      const category = await tx.category.findUnique({
        where: { id },
        include: { translations: true },
      });
      if (!category) throw new Fail({ code: 'not_found' });
      const verdict = canMove(await nodes(tx), id, parentId);
      if (verdict !== 'ok') throw new Fail({ code: verdict });
      if (category.parentId !== parentId) {
        const translations = Object.fromEntries(
          category.translations.map((t) => [t.locale, { slug: t.slug }]),
        );
        const clash = await slugClash(tx, parentId, id, translations);
        if (clash) throw new Fail({ code: 'slug_taken', locale: clash });
      }
      const siblings = await tx.category.findMany({
        where: { parentId },
        orderBy: [{ position: 'asc' }, { key: 'asc' }],
        select: { id: true },
      });
      const order = reorderSiblings(
        siblings.map((s) => s.id),
        id,
        index,
      );
      if (category.parentId !== parentId)
        await tx.category.update({ where: { id }, data: { parentId } });
      for (const [position, sid] of order.entries()) {
        await tx.category.update({ where: { id: sid }, data: { position } });
      }
    });
  } catch (e) {
    if (e instanceof Fail) return { ok: false, ...e.failure };
    throw e;
  }
  await writeAudit({
    adminUserId: adminId,
    action: 'category.move',
    entityType: 'Category',
    entityId: id,
    after: { parentId, index },
  });
  return { ok: true };
}

export async function deleteCategory(
  adminId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; code: 'not_found' | 'has_children' | 'has_products' }> {
  const c = await prisma.category.findUnique({
    where: { id },
    include: { _count: { select: { children: true, products: true } } },
  });
  if (!c) return { ok: false, code: 'not_found' };
  if (c._count.children > 0) return { ok: false, code: 'has_children' };
  if (c._count.products > 0) return { ok: false, code: 'has_products' };
  await prisma.category.delete({ where: { id } });
  if (c.imageUrl) await deleteUploadByUrl(c.imageUrl);
  await writeAudit({
    adminUserId: adminId,
    action: 'category.delete',
    entityType: 'Category',
    entityId: id,
    before: { key: c.key },
  });
  return { ok: true };
}

export async function setCategoryImage(
  adminId: string,
  id: string,
  bytes: Uint8Array,
): Promise<{ ok: true } | { ok: false; code: 'not_found' | 'not_image' | 'too_large' }> {
  if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, code: 'too_large' };
  const kind = sniffImage(bytes);
  if (!kind) return { ok: false, code: 'not_image' };
  const c = await prisma.category.findUnique({ where: { id }, select: { imageUrl: true } });
  if (!c) return { ok: false, code: 'not_found' };
  const url = await saveImage('categories', bytes, kind);
  await prisma.category.update({ where: { id }, data: { imageUrl: url } });
  if (c.imageUrl) await deleteUploadByUrl(c.imageUrl);
  await writeAudit({
    adminUserId: adminId,
    action: 'category.image.set',
    entityType: 'Category',
    entityId: id,
  });
  return { ok: true };
}

export async function removeCategoryImage(adminId: string, id: string): Promise<boolean> {
  const c = await prisma.category.findUnique({ where: { id }, select: { imageUrl: true } });
  if (!c) return false;
  await prisma.category.update({ where: { id }, data: { imageUrl: null } });
  if (c.imageUrl) await deleteUploadByUrl(c.imageUrl);
  await writeAudit({
    adminUserId: adminId,
    action: 'category.image.remove',
    entityType: 'Category',
    entityId: id,
  });
  return true;
}

/** Attributes that can be assigned to a category (those backed by a product column are not filters). */
export async function listAssignableAttributes() {
  const rows = await prisma.attribute.findMany({
    orderBy: { position: 'asc' },
    include: { translations: { where: { locale: 'ro' } } },
  });
  return rows.map((a) => ({
    id: a.id,
    name: a.translations[0]?.name ?? a.key,
    type: a.type,
    filterable: a.filterable,
  }));
}
