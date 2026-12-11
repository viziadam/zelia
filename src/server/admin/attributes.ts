import { randomUUID } from 'node:crypto';
import {
  emptyAttributeForm,
  type AttributeData,
  type AttributeFormInput,
} from '@/domain/attribute-form';
import { PRODUCT_LOCALES } from '@/domain/product-form';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

export type AttributeRow = {
  id: string;
  key: string;
  type: 'TEXT' | 'NUMBER' | 'SELECT' | 'COLOR';
  unit: string | null;
  filterable: boolean;
  isVariantAxis: boolean;
  /** Backed by a product column (dimensions, weight, volume): fixed type, cannot be deleted. */
  productField: string | null;
  name: string;
  optionCount: number;
  productCount: number;
  categoryCount: number;
};

export async function listAttributes(): Promise<AttributeRow[]> {
  const rows = await prisma.attribute.findMany({
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
    include: {
      translations: { where: { locale: 'ro' } },
      _count: { select: { options: true, categories: true } },
    },
  });
  // distinct products per attribute
  const usage = await prisma.productAttributeValue.groupBy({
    by: ['attributeId'],
    _count: { productId: true },
  });
  const used = new Map(usage.map((u) => [u.attributeId, u._count.productId]));
  return rows.map((a) => ({
    id: a.id,
    key: a.key,
    type: a.type,
    unit: a.unit,
    filterable: a.filterable,
    isVariantAxis: a.isVariantAxis,
    productField: a.productField,
    name: a.translations[0]?.name ?? a.key,
    optionCount: a._count.options,
    productCount: used.get(a.id) ?? 0,
    categoryCount: a._count.categories,
  }));
}

export type AttributeEditData = {
  id: string;
  form: AttributeFormInput;
  productField: string | null;
  productCount: number;
};

export async function getAttributeForEdit(id: string): Promise<AttributeEditData | null> {
  const a = await prisma.attribute.findUnique({
    where: { id },
    include: {
      translations: true,
      options: { orderBy: { position: 'asc' }, include: { translations: true } },
      _count: { select: { values: true } },
    },
  });
  if (!a) return null;
  const form = emptyAttributeForm();
  form.key = a.key;
  form.type = a.type;
  form.unit = a.unit ?? '';
  form.filterable = a.filterable;
  form.isVariantAxis = a.isVariantAxis;
  for (const l of PRODUCT_LOCALES)
    form.names[l] = a.translations.find((t) => t.locale === l)?.name ?? '';
  form.options = a.options.map((o) => ({
    id: o.id,
    key: o.key,
    colorHex: o.colorHex ?? '',
    names: Object.fromEntries(
      PRODUCT_LOCALES.map((l) => [l, o.translations.find((t) => t.locale === l)?.name ?? '']),
    ) as AttributeFormInput['names'],
  }));
  return { id: a.id, form, productField: a.productField, productCount: a._count.values };
}

export type AttributeFailure =
  | { code: 'key_taken' }
  | { code: 'not_found' }
  | { code: 'type_locked' }
  | { code: 'bad_reference' };
export type AttributeSaveResult = { ok: true; id: string } | ({ ok: false } & AttributeFailure);

class Fail extends Error {
  constructor(readonly failure: AttributeFailure) {
    super(failure.code);
  }
}

export async function saveAttribute(
  adminId: string,
  id: string | null,
  d: AttributeData,
): Promise<AttributeSaveResult> {
  try {
    const savedId = await prisma.$transaction(async (tx) => {
      const existing = id
        ? await tx.attribute.findUnique({
            where: { id },
            include: { options: { select: { id: true } }, _count: { select: { values: true } } },
          })
        : null;
      if (id && !existing) throw new Fail({ code: 'not_found' });
      const keyOwner = await tx.attribute.findUnique({
        where: { key: d.key },
        select: { id: true },
      });
      if (keyOwner && keyOwner.id !== id) throw new Fail({ code: 'key_taken' });
      // The type decides how product values are stored; only an attribute nobody uses can change it.
      if (
        existing &&
        existing.type !== d.type &&
        (existing.productField || existing._count.values > 0)
      ) {
        throw new Fail({ code: 'type_locked' });
      }
      const ownOptionIds = new Set(existing?.options.map((o) => o.id));
      if (d.options.some((o) => o.id && !ownOptionIds.has(o.id)))
        throw new Fail({ code: 'bad_reference' });

      const scalar = {
        key: d.key,
        type: d.type,
        unit: d.unit,
        filterable: d.filterable,
        isVariantAxis: d.isVariantAxis,
      };
      const attribute = existing
        ? await tx.attribute.update({ where: { id: existing.id }, data: scalar })
        : await tx.attribute.create({
            data: {
              ...scalar,
              position:
                ((await tx.attribute.aggregate({ _max: { position: true } }))._max.position ?? -1) +
                1,
            },
          });

      for (const locale of PRODUCT_LOCALES) {
        const name = d.names[locale];
        if (name) {
          await tx.attributeTranslation.upsert({
            where: { attributeId_locale: { attributeId: attribute.id, locale } },
            create: { attributeId: attribute.id, locale, name },
            update: { name },
          });
        } else {
          await tx.attributeTranslation.deleteMany({
            where: { attributeId: attribute.id, locale },
          });
        }
      }

      // Options: removed ones are deleted (product values pointing at them are cleared), the rest upserted in order.
      const keep = new Set(d.options.map((o) => o.id).filter(Boolean) as string[]);
      await tx.attributeOption.deleteMany({
        where: { attributeId: attribute.id, id: { notIn: [...keep] } },
      });
      // Keys are unique per attribute: every option first gets a temporary key, so swapping two keys cannot collide.
      const optionIds: string[] = [];
      for (const [position, o] of d.options.entries()) {
        const tmp = `~${randomUUID()}`;
        const data = { colorHex: o.colorHex, position, key: tmp };
        const option = o.id
          ? await tx.attributeOption.update({ where: { id: o.id }, data })
          : await tx.attributeOption.create({ data: { attributeId: attribute.id, ...data } });
        optionIds.push(option.id);
        for (const locale of PRODUCT_LOCALES) {
          const name = o.names[locale];
          if (name) {
            await tx.attributeOptionTranslation.upsert({
              where: { optionId_locale: { optionId: option.id, locale } },
              create: { optionId: option.id, locale, name },
              update: { name },
            });
          } else {
            await tx.attributeOptionTranslation.deleteMany({
              where: { optionId: option.id, locale },
            });
          }
        }
      }
      for (const [i, o] of d.options.entries()) {
        await tx.attributeOption.update({ where: { id: optionIds[i]! }, data: { key: o.key } });
      }
      return attribute.id;
    });
    await writeAudit({
      adminUserId: adminId,
      action: id ? 'attribute.update' : 'attribute.create',
      entityType: 'Attribute',
      entityId: savedId,
      after: { key: d.key, type: d.type, options: d.options.length },
    });
    return { ok: true, id: savedId };
  } catch (e) {
    if (e instanceof Fail) return { ok: false, ...e.failure };
    if ((e as { code?: string }).code === 'P2002') return { ok: false, code: 'key_taken' };
    throw e;
  }
}

/** Swaps an attribute with its neighbour in the display order (direction -1 = earlier). */
export async function moveAttribute(
  adminId: string,
  id: string,
  direction: -1 | 1,
): Promise<boolean> {
  const rows = await prisma.attribute.findMany({
    orderBy: [{ position: 'asc' }, { key: 'asc' }],
    select: { id: true },
  });
  const i = rows.findIndex((r) => r.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= rows.length) return false;
  const order = rows.map((r) => r.id);
  [order[i], order[j]] = [order[j]!, order[i]!];
  await prisma.$transaction(
    order.map((rid, position) =>
      prisma.attribute.update({ where: { id: rid }, data: { position } }),
    ),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'attribute.move',
    entityType: 'Attribute',
    entityId: id,
  });
  return true;
}

export async function deleteAttribute(
  adminId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; code: 'not_found' | 'protected' | 'in_use' }> {
  const a = await prisma.attribute.findUnique({
    where: { id },
    include: { _count: { select: { values: true } } },
  });
  if (!a) return { ok: false, code: 'not_found' };
  if (a.productField) return { ok: false, code: 'protected' };
  if (a._count.values > 0) return { ok: false, code: 'in_use' };
  await prisma.attribute.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'attribute.delete',
    entityType: 'Attribute',
    entityId: id,
    before: { key: a.key },
  });
  return { ok: true };
}
