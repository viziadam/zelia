import type { Prisma } from '@/generated/prisma/client';
import {
  emptyGuideForm,
  GUIDE_LOCALES,
  type GuideData,
  type GuideFormInput,
  type GuideLocale,
} from '@/domain/guides';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

export type GuideRow = {
  id: string;
  title: string;
  locales: GuideLocale[];
  published: boolean;
  updatedAt: Date;
};

export async function listGuideRows(): Promise<GuideRow[]> {
  const rows = await prisma.guide.findMany({
    orderBy: { updatedAt: 'desc' },
    include: { translations: { select: { locale: true, title: true } } },
  });
  return rows.map((g) => ({
    id: g.id,
    title: g.translations.find((t) => t.locale === 'ro')?.title ?? g.translations[0]?.title ?? g.id,
    locales: g.translations.map((t) => t.locale),
    published: g.published,
    updatedAt: g.updatedAt,
  }));
}

export async function getGuideForEdit(
  id: string,
): Promise<{ id: string; form: GuideFormInput } | null> {
  const g = await prisma.guide.findUnique({ where: { id }, include: { translations: true } });
  if (!g) return null;
  const products = g.relatedProductIds.length
    ? await prisma.product.findMany({
        where: { id: { in: g.relatedProductIds } },
        select: { id: true, sku: true },
      })
    : [];
  const sku = new Map(products.map((p) => [p.id, p.sku]));
  const form = emptyGuideForm();
  form.published = g.published;
  form.author = g.author ?? '';
  form.coverImageUrl = g.coverImageUrl ?? '';
  form.relatedSkus = g.relatedProductIds.flatMap((pid) => sku.get(pid) ?? []).join('\n');
  form.relatedCategoryIds = g.relatedCategoryIds;
  for (const l of GUIDE_LOCALES) {
    const t = g.translations.find((x) => x.locale === l);
    if (t)
      form.translations[l] = {
        title: t.title,
        slug: t.slug,
        excerpt: t.excerpt ?? '',
        body: t.body,
        seoTitle: t.seoTitle ?? '',
        seoDescription: t.seoDescription ?? '',
      };
  }
  return { id: g.id, form };
}

export type GuideSaveResult =
  { ok: true; id: string } | { ok: false; errors: Record<string, string> };

/** Creates or updates a guide with its language versions. All-or-nothing; the first publication sets `publishedAt`. */
export async function saveGuide(
  adminId: string,
  id: string | null,
  d: GuideData,
): Promise<GuideSaveResult> {
  const errors: Record<string, string> = {};

  const skuToId = new Map<string, string>();
  if (d.relatedSkus.length) {
    const found = await prisma.product.findMany({
      where: { sku: { in: d.relatedSkus } },
      select: { id: true, sku: true },
    });
    for (const p of found) skuToId.set(p.sku, p.id);
    if (d.relatedSkus.some((s) => !skuToId.has(s))) errors.relatedSkus = 'unknown_sku';
  }
  if (d.relatedCategoryIds.length) {
    const n = await prisma.category.count({ where: { id: { in: d.relatedCategoryIds } } });
    if (n !== d.relatedCategoryIds.length) errors.relatedCategoryIds = 'unknown_category';
  }
  for (const l of GUIDE_LOCALES) {
    const t = d.translations[l];
    if (!t) continue;
    const clash = await prisma.guideTranslation.findFirst({
      where: { locale: l, slug: t.slug, ...(id ? { guideId: { not: id } } : {}) },
      select: { id: true },
    });
    if (clash) errors[`${l}.slug`] = 'slug_taken';
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  const existing = id ? await prisma.guide.findUnique({ where: { id } }) : null;
  if (id && !existing) return { ok: false, errors: { _: 'notFound' } };

  const scalar = {
    published: d.published,
    publishedAt: d.published
      ? (existing?.publishedAt ?? new Date())
      : (existing?.publishedAt ?? null),
    author: d.author,
    coverImageUrl: d.coverImageUrl,
    relatedProductIds: d.relatedSkus.flatMap((s) => skuToId.get(s) ?? []),
    relatedCategoryIds: d.relatedCategoryIds,
  };
  try {
    const savedId = await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const g = existing
        ? await tx.guide.update({ where: { id: existing.id }, data: scalar })
        : await tx.guide.create({ data: scalar });
      for (const l of GUIDE_LOCALES) {
        const t = d.translations[l];
        if (t) {
          await tx.guideTranslation.upsert({
            where: { guideId_locale: { guideId: g.id, locale: l } },
            create: { guideId: g.id, locale: l, ...t },
            update: t,
          });
        } else {
          await tx.guideTranslation.deleteMany({ where: { guideId: g.id, locale: l } });
        }
      }
      return g.id;
    });
    await writeAudit({
      adminUserId: adminId,
      action: existing ? 'guide.update' : 'guide.create',
      entityType: 'Guide',
      entityId: savedId,
      after: {
        published: d.published,
        titles: Object.fromEntries(
          GUIDE_LOCALES.flatMap((l) => (d.translations[l] ? [[l, d.translations[l]!.title]] : [])),
        ),
      },
    });
    return { ok: true, id: savedId };
  } catch (e) {
    // A concurrent save took the same slug between the check and the write.
    if ((e as { code?: string }).code === 'P2002')
      return { ok: false, errors: { 'ro.slug': 'slug_taken' } };
    throw e;
  }
}

export async function deleteGuide(adminId: string, id: string): Promise<boolean> {
  const g = await prisma.guide.findUnique({ where: { id }, include: { translations: true } });
  if (!g) return false;
  await prisma.guide.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'guide.delete',
    entityType: 'Guide',
    entityId: id,
    before: { titles: Object.fromEntries(g.translations.map((t) => [t.locale, t.title])) },
  });
  return true;
}
