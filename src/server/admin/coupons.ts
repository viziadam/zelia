import {
  emptyCouponForm,
  validateCouponForm,
  type CouponErrors,
  type CouponFormInput,
} from '@/domain/coupon-form';
import type { CouponType } from '@/domain/coupon';
import { formatBaniInput } from '@/domain/product-form';
import { utcToLocalInput } from '@/domain/promotion-form';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';

export type CouponStatus = 'scheduled' | 'active' | 'ended' | 'exhausted' | 'disabled';

export type CouponListRow = {
  id: string;
  code: string;
  description: string;
  type: CouponType;
  value: number;
  minCartBani: number;
  startsAt: Date | null;
  endsAt: Date | null;
  maxRedemptions: number | null;
  used: number;
  status: CouponStatus;
};

export function couponStatus(
  c: {
    enabled: boolean;
    startsAt: Date | null;
    endsAt: Date | null;
    maxRedemptions: number | null;
  },
  used: number,
  now: Date,
): CouponStatus {
  if (!c.enabled) return 'disabled';
  if (c.startsAt && c.startsAt.getTime() > now.getTime()) return 'scheduled';
  if (c.endsAt && c.endsAt.getTime() <= now.getTime()) return 'ended';
  if (c.maxRedemptions != null && used >= c.maxRedemptions) return 'exhausted';
  return 'active';
}

export async function listCoupons(now = new Date()): Promise<CouponListRow[]> {
  const rows = await prisma.coupon.findMany({
    orderBy: { createdAt: 'desc' },
    include: { translations: true, _count: { select: { redemptions: true } } },
  });
  return rows.map((c) => ({
    id: c.id,
    code: c.code,
    description: c.translations.find((t) => t.locale === 'ro')?.description ?? '',
    type: c.type,
    value: c.value,
    minCartBani: c.minCartBani,
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    maxRedemptions: c.maxRedemptions,
    used: c._count.redemptions,
    status: couponStatus(c, c._count.redemptions, now),
  }));
}

/** The form values of an existing coupon (null when it does not exist). */
export async function getCouponForm(id: string): Promise<CouponFormInput | null> {
  const c = await prisma.coupon.findUnique({
    where: { id },
    include: {
      translations: true,
      targets: {
        include: { product: { select: { sku: true } }, category: { select: { key: true } } },
      },
    },
  });
  if (!c) return null;
  const tr = (l: 'ro' | 'hu' | 'en') =>
    c.translations.find((t) => t.locale === l)?.description ?? '';
  return {
    ...emptyCouponForm(),
    code: c.code,
    type: c.type,
    value:
      c.type === 'PERCENT'
        ? String(c.value / 100).replace('.', ',')
        : c.type === 'FIXED'
          ? formatBaniInput(c.value)
          : '',
    minCart: c.minCartBani > 0 ? formatBaniInput(c.minCartBani) : '',
    startsAt: c.startsAt ? utcToLocalInput(c.startsAt, SHOP_TIME_ZONE) : '',
    endsAt: c.endsAt ? utcToLocalInput(c.endsAt, SHOP_TIME_ZONE) : '',
    maxRedemptions: c.maxRedemptions != null ? String(c.maxRedemptions) : '',
    maxPerCustomer: c.maxPerCustomer != null ? String(c.maxPerCustomer) : '',
    combinable: c.combinable,
    enabled: c.enabled,
    descriptionRo: tr('ro'),
    descriptionHu: tr('hu'),
    descriptionEn: tr('en'),
    skus: c.targets.flatMap((t) => (t.product ? [t.product.sku] : [])).join('\n'),
    categories: c.targets.flatMap((t) => (t.category ? [t.category.key] : [])),
  };
}

export async function saveCoupon(
  adminId: string,
  id: string | null,
  input: CouponFormInput,
): Promise<{ ok: true; id: string } | { ok: false; errors: CouponErrors; code?: string }> {
  const v = validateCouponForm(input, SHOP_TIME_ZONE);
  if (!v.data) return { ok: false, errors: v.errors };
  const d = v.data;

  const errors: CouponErrors = {};
  const clash = await prisma.coupon.findUnique({ where: { code: d.code }, select: { id: true } });
  if (clash && clash.id !== id) errors.code = 'code_taken';
  const products = d.skus.length
    ? await prisma.product.findMany({
        where: { sku: { in: d.skus } },
        select: { id: true },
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
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  if (id && !(await prisma.coupon.findUnique({ where: { id }, select: { id: true } })))
    return { ok: false, errors: {}, code: 'not_found' };

  const data = {
    code: d.code,
    type: d.type,
    value: d.value,
    minCartBani: d.minCartBani,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    maxRedemptions: d.maxRedemptions,
    maxPerCustomer: d.maxPerCustomer,
    combinable: d.combinable,
    enabled: d.enabled,
  };
  const translations = (['ro', 'hu', 'en'] as const).flatMap((locale) => {
    const description = d.descriptions[locale];
    return description ? [{ locale, description }] : [];
  });
  const targets = [
    ...products.map((p) => ({ productId: p.id })),
    ...categories.map((c) => ({ categoryId: c.id })),
  ];

  const saved = await prisma.$transaction(async (tx) => {
    if (id) {
      await tx.couponTranslation.deleteMany({ where: { couponId: id } });
      await tx.couponTarget.deleteMany({ where: { couponId: id } });
      return tx.coupon.update({
        where: { id },
        data: { ...data, translations: { create: translations }, targets: { create: targets } },
      });
    }
    return tx.coupon.create({
      data: { ...data, translations: { create: translations }, targets: { create: targets } },
    });
  });
  await writeAudit({
    adminUserId: adminId,
    action: id ? 'coupon.update' : 'coupon.create',
    entityType: 'Coupon',
    entityId: saved.id,
    after: { ...data, targets: targets.length },
  });
  return { ok: true, id: saved.id };
}

/** A coupon that was used on orders is kept (the orders refer to it): switch it off instead. */
export async function deleteCoupon(
  adminId: string,
  id: string,
): Promise<'deleted' | 'not_found' | 'has_redemptions'> {
  const c = await prisma.coupon.findUnique({
    where: { id },
    include: { _count: { select: { redemptions: true } } },
  });
  if (!c) return 'not_found';
  if (c._count.redemptions > 0) return 'has_redemptions';
  await prisma.coupon.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'coupon.delete',
    entityType: 'Coupon',
    entityId: id,
    before: { code: c.code, type: c.type, value: c.value },
  });
  return 'deleted';
}
