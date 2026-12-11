import type { Prisma } from '@/generated/prisma/client';
import {
  evaluateCoupon,
  normalizeCouponCode,
  type CouponRejection,
  type CouponRule,
  type CouponType,
} from '@/domain/coupon';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { ancestorIndex } from '@/server/promotions';

type Db = Prisma.TransactionClient | typeof prisma;

export type CartCouponLine = { productId: string; lineTotalBani: number; onSale: boolean };

export type AppliedCoupon = {
  id: string;
  code: string;
  type: CouponType;
  description: string;
  discountBani: number;
  freeShipping: boolean;
};

export type CartCouponResult =
  | { ok: true; coupon: AppliedCoupon }
  | { ok: false; reason: CouponRejection; minCartBani?: number };

/**
 * Checks `rawCode` against the cart. Pass the transaction and `lock` when the result decides an
 * order: the coupon row is locked until the transaction ends, so the usage limits cannot be beaten by
 * two orders placed at the same moment.
 */
export async function evaluateCartCoupon(args: {
  rawCode: string;
  locale: AppLocale;
  lines: readonly CartCouponLine[];
  volumeDiscountBani?: number;
  email?: string | null;
  customerId?: string | null;
  now?: Date;
  db?: Db;
  lock?: boolean;
}): Promise<CartCouponResult> {
  const db = args.db ?? prisma;
  const code = normalizeCouponCode(args.rawCode);
  if (!code) return { ok: false, reason: 'not_found' };
  const row = await db.coupon.findUnique({
    where: { code },
    include: { targets: true, translations: true },
  });
  if (!row) return { ok: false, reason: 'not_found' };
  if (args.lock) await db.$queryRaw`SELECT id FROM "Coupon" WHERE id = ${row.id} FOR UPDATE`;

  const email = args.email?.trim().toLowerCase() || null;
  const [total, byCustomer, anc, products] = await Promise.all([
    row.maxRedemptions != null ? db.couponRedemption.count({ where: { couponId: row.id } }) : 0,
    row.maxPerCustomer != null && (email || args.customerId)
      ? db.couponRedemption.count({
          where: {
            couponId: row.id,
            OR: [
              ...(email ? [{ email }] : []),
              ...(args.customerId ? [{ customerId: args.customerId }] : []),
            ],
          },
        })
      : 0,
    ancestorIndex(),
    db.product.findMany({
      where: { id: { in: args.lines.map((l) => l.productId) } },
      select: { id: true, categories: { select: { categoryId: true } } },
    }),
  ]);
  const cats = new Map(
    products.map((p) => [
      p.id,
      [...new Set(p.categories.flatMap((c) => anc.get(c.categoryId) ?? [c.categoryId]))],
    ]),
  );
  const rule: CouponRule = {
    id: row.id,
    code: row.code,
    type: row.type,
    value: row.value,
    minCartBani: row.minCartBani,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    maxRedemptions: row.maxRedemptions,
    maxPerCustomer: row.maxPerCustomer,
    combinable: row.combinable,
    enabled: row.enabled,
    targetProductIds: row.targets.flatMap((t) => (t.productId ? [t.productId] : [])),
    targetCategoryIds: row.targets.flatMap((t) => (t.categoryId ? [t.categoryId] : [])),
  };
  const volume = args.volumeDiscountBani ?? 0;
  const goods = args.lines.reduce((s, l) => s + l.lineTotalBani, 0);
  const result = evaluateCoupon({
    coupon: rule,
    lines: args.lines.map((l) => ({
      productId: l.productId,
      categoryIds: cats.get(l.productId) ?? [],
      lineTotalBani: l.lineTotalBani,
      onSale: l.onSale,
    })),
    cartBani: goods - volume,
    volumeDiscountBani: volume,
    usage: { total, byCustomer },
    now: args.now ?? new Date(),
  });
  if (!result.ok) return result;
  const t =
    row.translations.find((x) => x.locale === args.locale) ??
    row.translations.find((x) => x.locale === 'ro');
  return {
    ok: true,
    coupon: {
      id: row.id,
      code: row.code,
      type: row.type,
      description: t?.description ?? '',
      discountBani: result.discountBani,
      freeShipping: result.freeShipping,
    },
  };
}
