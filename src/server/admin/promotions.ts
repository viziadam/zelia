import { isActive } from '@/domain/promotion';
import {
  emptyPromotionForm,
  utcToLocalInput,
  validatePromotionForm,
  type PromotionErrors,
  type PromotionFormInput,
} from '@/domain/promotion-form';
import { formatBaniInput } from '@/domain/product-form';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

export type PromotionStatus = 'scheduled' | 'active' | 'ended' | 'disabled';

export type PromotionListRow = {
  id: string;
  name: string;
  type: 'PERCENT' | 'FIXED_PRICE';
  value: number;
  startsAt: Date;
  endsAt: Date | null;
  status: PromotionStatus;
  targets: number;
};

export function promotionStatus(
  p: { enabled: boolean; startsAt: Date; endsAt: Date | null },
  now: Date,
): PromotionStatus {
  if (!p.enabled) return 'disabled';
  if (isActive({ ...p, id: '', type: 'PERCENT', value: 1, showCountdown: false }, now))
    return 'active';
  return p.startsAt.getTime() > now.getTime() ? 'scheduled' : 'ended';
}

export async function listPromotions(now = new Date()): Promise<PromotionListRow[]> {
  const rows = await prisma.promotion.findMany({
    orderBy: [{ startsAt: 'desc' }],
    include: { translations: true, _count: { select: { targets: true } } },
  });
  return rows.map((p) => ({
    id: p.id,
    name: p.translations.find((t) => t.locale === 'ro')?.name ?? '—',
    type: p.type,
    value: p.value,
    startsAt: p.startsAt,
    endsAt: p.endsAt,
    status: promotionStatus(p, now),
    targets: p._count.targets,
  }));
}

export type CategoryOption = { key: string; name: string; depth: number };

/** All categories as a flat, indented list (Romanian names) for the target picker. */
export async function categoryOptions(): Promise<CategoryOption[]> {
  const cats = await prisma.category.findMany({
    include: { translations: { where: { locale: 'ro' } } },
    orderBy: { position: 'asc' },
  });
  const byParent = new Map<string | null, typeof cats>();
  for (const c of cats) byParent.set(c.parentId, [...(byParent.get(c.parentId) ?? []), c]);
  const out: CategoryOption[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const c of byParent.get(parent) ?? []) {
      out.push({ key: c.key, name: c.translations[0]?.name ?? c.key, depth });
      walk(c.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

/** The form values of an existing promotion (null when it does not exist). */
export async function getPromotionForm(id: string): Promise<PromotionFormInput | null> {
  const p = await prisma.promotion.findUnique({
    where: { id },
    include: {
      translations: true,
      targets: {
        include: { product: { select: { sku: true } }, category: { select: { key: true } } },
      },
    },
  });
  if (!p) return null;
  const tr = (l: 'ro' | 'hu' | 'en') => p.translations.find((t) => t.locale === l);
  return {
    ...emptyPromotionForm(),
    nameRo: tr('ro')?.name ?? '',
    nameHu: tr('hu')?.name ?? '',
    nameEn: tr('en')?.name ?? '',
    badgeRo: tr('ro')?.badgeText ?? '',
    badgeHu: tr('hu')?.badgeText ?? '',
    badgeEn: tr('en')?.badgeText ?? '',
    type: p.type,
    value:
      p.type === 'PERCENT' ? String(p.value / 100).replace('.', ',') : formatBaniInput(p.value),
    startsAt: utcToLocalInput(p.startsAt, SHOP_TIME_ZONE),
    endsAt: p.endsAt ? utcToLocalInput(p.endsAt, SHOP_TIME_ZONE) : '',
    showCountdown: p.showCountdown,
    enabled: p.enabled,
    skus: p.targets.flatMap((t) => (t.product ? [t.product.sku] : [])).join('\n'),
    categories: p.targets.flatMap((t) => (t.category ? [t.category.key] : [])),
    groups: p.targets.flatMap((t) => (t.variantGroupCode ? [t.variantGroupCode] : [])).join('\n'),
  };
}

export async function savePromotion(
  adminId: string,
  id: string | null,
  input: PromotionFormInput,
): Promise<{ ok: true; id: string } | { ok: false; errors: PromotionErrors; code?: string }> {
  const v = validatePromotionForm(input, SHOP_TIME_ZONE);
  if (!v.data) return { ok: false, errors: v.errors };
  const d = v.data;

  const errors: PromotionErrors = {};
  const products = d.skus.length
    ? await prisma.product.findMany({
        where: { sku: { in: d.skus } },
        select: { id: true, sku: true },
      })
    : [];
  if (products.length !== d.skus.length) errors.skus = 'unknown_sku';
  const categories = d.categoryKeys.length
    ? await prisma.category.findMany({
        where: { key: { in: d.categoryKeys } },
        select: { id: true },
      })
    : [];
  if (categories.length !== d.categoryKeys.length) errors.categories = 'unknown_category';
  const groups = d.groups.length
    ? await prisma.variantGroup.findMany({
        where: { code: { in: d.groups } },
        select: { code: true },
      })
    : [];
  if (groups.length !== d.groups.length) errors.groups = 'unknown_group';
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  if (id && !(await prisma.promotion.findUnique({ where: { id }, select: { id: true } })))
    return { ok: false, errors: {}, code: 'not_found' };

  const data = {
    type: d.type,
    value: d.value,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    showCountdown: d.showCountdown,
    enabled: d.enabled,
  };
  const translations = (['ro', 'hu', 'en'] as const).flatMap((locale) => {
    const name = d.names[locale];
    return name ? [{ locale, name, badgeText: d.badges[locale] }] : [];
  });
  const targets = [
    ...products.map((p) => ({ productId: p.id })),
    ...categories.map((c) => ({ categoryId: c.id })),
    ...groups.map((g) => ({ variantGroupCode: g.code })),
  ];

  const saved = await prisma.$transaction(async (tx) => {
    if (id) {
      await tx.promotionTranslation.deleteMany({ where: { promotionId: id } });
      await tx.promotionTarget.deleteMany({ where: { promotionId: id } });
      return tx.promotion.update({
        where: { id },
        data: { ...data, translations: { create: translations }, targets: { create: targets } },
      });
    }
    return tx.promotion.create({
      data: { ...data, translations: { create: translations }, targets: { create: targets } },
    });
  });
  await writeAudit({
    adminUserId: adminId,
    action: id ? 'promotion.update' : 'promotion.create',
    entityType: 'Promotion',
    entityId: saved.id,
    after: { ...data, name: d.names.ro, targets: targets.length },
  });
  return { ok: true, id: saved.id };
}

export async function deletePromotion(adminId: string, id: string): Promise<boolean> {
  const p = await prisma.promotion.findUnique({ where: { id }, include: { translations: true } });
  if (!p) return false;
  await prisma.promotion.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'promotion.delete',
    entityType: 'Promotion',
    entityId: id,
    before: {
      name: p.translations.find((t) => t.locale === 'ro')?.name,
      type: p.type,
      value: p.value,
    },
  });
  return true;
}
