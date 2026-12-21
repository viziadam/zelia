import { z } from 'zod';
import type { RecType } from '@/domain/growth/recommendations';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';

/**
 * How an approved recommendation changes the shop, and how that change is undone (S7.4). Every applier reads the
 * live value first and returns it as `before`; `revert` restores it only if nobody changed the value since
 * (otherwise a later human edit would be overwritten).
 */
export type ApplyResult = { before: Prisma.InputJsonValue; applied: Prisma.InputJsonValue };
export type RevertResult = 'ok' | 'changed_since' | 'missing';
export type Applier = {
  /** The part of `proposed` an editor may change before approving, if any (a text). */
  editable: boolean;
  apply: (proposed: unknown) => Promise<ApplyResult>;
  revert: (before: unknown, applied: unknown) => Promise<RevertResult>;
};

export class ApplyError extends Error {
  constructor(readonly code: 'invalid' | 'target_missing' | 'exists') {
    super(code);
  }
}

const locale = z.enum(['ro', 'hu', 'en']);
const text = z.string().trim().min(1).max(2000);

// ---- SEO meta (title / description of a product or category) -----------------------------------------------

const seoMetaProposed = z.object({
  kind: z.enum(['product', 'category']),
  id: z.string().min(1),
  locale,
  field: z.enum(['seoTitle', 'seoDescription']),
  text,
});

const seoMeta: Applier = {
  editable: true,
  async apply(raw) {
    const p = seoMetaProposed.safeParse(raw);
    if (!p.success) throw new ApplyError('invalid');
    const { kind, id, locale: l, field, text: value } = p.data;
    if (kind === 'product') {
      const row = await prisma.productTranslation.findUnique({
        where: { productId_locale: { productId: id, locale: l } },
      });
      if (!row) throw new ApplyError('target_missing');
      await prisma.productTranslation.update({ where: { id: row.id }, data: { [field]: value } });
      return { before: { value: row[field] ?? null }, applied: { value } };
    }
    const row = await prisma.categoryTranslation.findUnique({
      where: { categoryId_locale: { categoryId: id, locale: l } },
    });
    if (!row) throw new ApplyError('target_missing');
    await prisma.categoryTranslation.update({ where: { id: row.id }, data: { [field]: value } });
    return { before: { value: row[field] ?? null }, applied: { value } };
  },
  async revert(before, applied) {
    // The target is named in `proposed`, which the service passes along inside `applied.target`.
    const a = z
      .object({ value: z.string(), target: seoMetaProposed.omit({ text: true }) })
      .safeParse(applied);
    const b = z.object({ value: z.string().nullable() }).safeParse(before);
    if (!a.success || !b.success) return 'missing';
    const { kind, id, locale: l, field } = a.data.target;
    if (kind === 'product') {
      const row = await prisma.productTranslation.findUnique({
        where: { productId_locale: { productId: id, locale: l } },
      });
      if (!row) return 'missing';
      if ((row[field] ?? null) !== a.data.value) return 'changed_since';
      await prisma.productTranslation.update({
        where: { id: row.id },
        data: { [field]: b.data.value },
      });
      return 'ok';
    }
    const row = await prisma.categoryTranslation.findUnique({
      where: { categoryId_locale: { categoryId: id, locale: l } },
    });
    if (!row) return 'missing';
    if ((row[field] ?? null) !== a.data.value) return 'changed_since';
    await prisma.categoryTranslation.update({
      where: { id: row.id },
      data: { [field]: b.data.value },
    });
    return 'ok';
  },
};

// ---- image alt text ----------------------------------------------------------------------------------------

const altProposed = z.object({ imageId: z.string().min(1), locale, text });

const altText: Applier = {
  editable: true,
  async apply(raw) {
    const p = altProposed.safeParse(raw);
    if (!p.success) throw new ApplyError('invalid');
    const { imageId, locale: l, text: value } = p.data;
    const image = await prisma.productImage.findUnique({ where: { id: imageId } });
    if (!image) throw new ApplyError('target_missing');
    const existing = await prisma.productImageTranslation.findUnique({
      where: { imageId_locale: { imageId, locale: l } },
    });
    await prisma.productImageTranslation.upsert({
      where: { imageId_locale: { imageId, locale: l } },
      create: { imageId, locale: l, alt: value },
      update: { alt: value },
    });
    return { before: { value: existing?.alt ?? null }, applied: { value } };
  },
  async revert(before, applied) {
    const a = z
      .object({ value: z.string(), target: altProposed.omit({ text: true }) })
      .safeParse(applied);
    const b = z.object({ value: z.string().nullable() }).safeParse(before);
    if (!a.success || !b.success) return 'missing';
    const { imageId, locale: l } = a.data.target;
    const row = await prisma.productImageTranslation.findUnique({
      where: { imageId_locale: { imageId, locale: l } },
    });
    if (!row) return 'missing';
    if (row.alt !== a.data.value) return 'changed_since';
    if (b.data.value === null)
      await prisma.productImageTranslation.delete({
        where: { imageId_locale: { imageId, locale: l } },
      });
    else
      await prisma.productImageTranslation.update({
        where: { imageId_locale: { imageId, locale: l } },
        data: { alt: b.data.value },
      });
    return 'ok';
  },
};

// ---- 404 -> 301 redirect ------------------------------------------------------------------------------------

const redirectProposed = z.object({
  fromPath: z.string().startsWith('/').max(500),
  toPath: z.string().startsWith('/').max(500),
});

const redirect404: Applier = {
  editable: false,
  async apply(raw) {
    const p = redirectProposed.safeParse(raw);
    if (!p.success || p.data.fromPath === p.data.toPath) throw new ApplyError('invalid');
    const exists = await prisma.redirect.findUnique({ where: { fromPath: p.data.fromPath } });
    if (exists) throw new ApplyError('exists');
    const row = await prisma.redirect.create({
      data: { fromPath: p.data.fromPath, toPath: p.data.toPath, statusCode: 301 },
    });
    return { before: { value: null }, applied: { value: row.toPath, redirectId: row.id } };
  },
  async revert(_before, applied) {
    const a = z.object({ value: z.string(), redirectId: z.string() }).safeParse(applied);
    if (!a.success) return 'missing';
    const row = await prisma.redirect.findUnique({ where: { id: a.data.redirectId } });
    if (!row) return 'missing';
    if (row.toPath !== a.data.value) return 'changed_since';
    await prisma.redirect.delete({ where: { id: row.id } });
    return 'ok';
  },
};

// ---- text below a category's product list --------------------------------------------------------------------------

const categoryTextProposed = z.object({
  kind: z.literal('category'),
  id: z.string().min(1),
  locale,
  text: z.string().trim().min(1).max(5000),
});

const categoryText: Applier = {
  editable: true,
  async apply(raw) {
    const p = categoryTextProposed.safeParse(raw);
    if (!p.success) throw new ApplyError('invalid');
    const { id, locale: l, text: value } = p.data;
    const row = await prisma.categoryTranslation.findUnique({
      where: { categoryId_locale: { categoryId: id, locale: l } },
    });
    if (!row) throw new ApplyError('target_missing');
    await prisma.categoryTranslation.update({
      where: { id: row.id },
      data: { categoryBottomText: value },
    });
    return { before: { value: row.categoryBottomText ?? null }, applied: { value } };
  },
  async revert(before, applied) {
    const a = z
      .object({ value: z.string(), target: categoryTextProposed.omit({ text: true }) })
      .safeParse(applied);
    const b = z.object({ value: z.string().nullable() }).safeParse(before);
    if (!a.success || !b.success) return 'missing';
    const { id, locale: l } = a.data.target;
    const row = await prisma.categoryTranslation.findUnique({
      where: { categoryId_locale: { categoryId: id, locale: l } },
    });
    if (!row) return 'missing';
    if ((row.categoryBottomText ?? null) !== a.data.value) return 'changed_since';
    await prisma.categoryTranslation.update({
      where: { id: row.id },
      data: { categoryBottomText: b.data.value },
    });
    return 'ok';
  },
};

const APPLIERS: Partial<Record<RecType, Applier>> = {
  missing_meta_description: seoMeta,
  meta_rewrite: seoMeta,
  missing_alt_text: altText,
  category_text: categoryText,
  redirect_404: redirect404,
};

export const applierFor = (type: string): Applier | null => APPLIERS[type as RecType] ?? null;

/** The identifying part of `proposed` (everything but the new text), kept with `applied` for the undo. */
export function targetOf(type: string, proposed: unknown): Record<string, unknown> | null {
  const a = applierFor(type);
  if (!a || !a.editable) return null;
  if (!proposed || typeof proposed !== 'object') return null;
  const { text: _text, ...target } = proposed as Record<string, unknown>;
  return target;
}
