import { resolveSalePrices } from '@/server/promotions';
import { randomBytes } from 'node:crypto';
import { priceCart, clampQuantity, MAX_CART_LINES, type CartTotals } from '@/domain/cart';
import type { CouponRejection } from '@/domain/coupon';
import { applyDiscountsToTotals } from '@/domain/pricing';
import { nextTier, volumeDiscount, type VolumeTier } from '@/domain/volume-discount';
import { availableQuantity } from '@/domain/stock';
import { isVatMode, vatDisplay, type VatDisplay } from '@/domain/vat';
import type { AppLocale } from '@/i18n/routing';
import { evaluateCartCoupon, type AppliedCoupon } from '@/server/coupons';
import { loadVolumeTiers } from '@/server/volume-discount';
import { effectiveRedeem, pointsEarned, redeemLimits } from '@/domain/loyalty';
import { getBalance, loadLoyaltyConfig } from '@/server/loyalty';
import { prisma } from '@/server/db';
import { asInt, getSettings } from '@/server/settings';

/** Guest cart token (httpOnly). The cart itself lives in the database, so it survives refreshes. */
export const CART_COOKIE = 'zelia_cart';
export { CART_COUNT_COOKIE } from '@/lib/cart-count';
export const CART_MAX_AGE_SECONDS = 60 * 60 * 24 * 90;

export const newCartToken = (): string => randomBytes(24).toString('base64url');
export const isCartToken = (v: unknown): v is string =>
  typeof v === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(v);

export type AddResult =
  | { status: 'added' | 'limited'; count: number }
  | { status: 'sold_out' | 'invalid' | 'cart_full'; count: number };

async function sellable(productId: string) {
  const p = await prisma.product.findFirst({
    where: { id: productId, status: 'ACTIVE' },
    select: { id: true, supplierStock: true, stockBuffer: true },
  });
  return p ? { id: p.id, available: availableQuantity(p.supplierStock, p.stockBuffer) } : null;
}

export async function cartCount(cartId: string): Promise<number> {
  const rows = await prisma.cartItem.findMany({
    where: { cartId },
    select: {
      quantity: true,
      product: { select: { supplierStock: true, stockBuffer: true, status: true } },
    },
  });
  return rows.reduce(
    (n, r) =>
      r.product.status === 'ACTIVE'
        ? n +
          Math.min(r.quantity, availableQuantity(r.product.supplierStock, r.product.stockBuffer))
        : n,
    0,
  );
}

/** Adds `quantity` of a product to the cart behind `token`, creating the cart when needed. */
export async function addToCart(
  token: string,
  locale: AppLocale,
  productId: string,
  quantity: number,
): Promise<AddResult> {
  const requested = Math.trunc(quantity);
  if (!Number.isFinite(requested) || requested < 1) return { status: 'invalid', count: 0 };
  const product = await sellable(productId);
  if (!product) return { status: 'invalid', count: 0 };

  const cart = await prisma.cart.upsert({
    where: { token },
    create: { token, locale },
    update: { locale },
    select: { id: true, items: { select: { productId: true, quantity: true } } },
  });
  if (product.available <= 0) return { status: 'sold_out', count: await cartCount(cart.id) };

  const existing = cart.items.find((i) => i.productId === productId);
  if (!existing && cart.items.length >= MAX_CART_LINES)
    return { status: 'cart_full', count: await cartCount(cart.id) };
  const wanted = (existing?.quantity ?? 0) + requested;
  const next = clampQuantity(wanted, product.available);
  await prisma.cartItem.upsert({
    where: { cartId_productId: { cartId: cart.id, productId } },
    create: { cartId: cart.id, productId, quantity: next },
    update: { quantity: next },
  });
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  return { status: next < wanted ? 'limited' : 'added', count: await cartCount(cart.id) };
}

/** Sets a line's quantity (0 removes it). Returns the new item count, or null when there is no cart. */
export async function setQuantity(
  token: string,
  productId: string,
  quantity: number,
): Promise<number | null> {
  const cart = await prisma.cart.findUnique({ where: { token }, select: { id: true } });
  if (!cart) return null;
  const q = Math.trunc(quantity);
  if (!Number.isFinite(q) || q <= 0) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id, productId } });
  } else {
    const product = await sellable(productId);
    const next = clampQuantity(q, product?.available ?? 0);
    // A sold-out line keeps its quantity (the shopper sees why and removes it); otherwise cap at stock.
    if (next > 0)
      await prisma.cartItem.updateMany({
        where: { cartId: cart.id, productId },
        data: { quantity: next },
      });
  }
  await prisma.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  return cartCount(cart.id);
}

export type CartViewLine = {
  productId: string;
  name: string;
  brand: string;
  sku: string;
  slug: string;
  imageUrl: string | null;
  imageAlt: string;
  /** "Negru · M" style summary of the variant options. */
  variant: string;
  quantity: number;
  unitPriceBani: number;
  compareAtBani: number | null;
  available: number;
  lineTotalBani: number;
  effectiveQuantity: number;
  issue: 'out_of_stock' | 'quantity_reduced' | null;
};

export type CartView = {
  lines: CartViewLine[];
  totals: CartTotals;
  shipping: { name: string; minDays: number; maxDays: number } | null;
  vat: VatDisplay;
  vatNoteOverride: string | null;
  /** The volume tier in force and the next one up (the discount is already inside `totals`). */
  volume: {
    percentBps: number | null;
    next: { percentBps: number; minCartBani: number; remainingBani: number } | null;
  };
  /** The coupon in force (its discount is already inside `totals`). */
  coupon: AppliedCoupon | null;
  /** Why the stored coupon code no longer applies (shown next to the coupon box). */
  couponProblem: { code: string; reason: CouponRejection; minCartBani?: number } | null;
  /** The loyalty program as it applies to this cart (null when the program is off). */
  loyalty: {
    signedIn: boolean;
    availablePoints: number;
    pendingPoints: number;
    /** Points paid with in this cart (their value is already inside `totals`). */
    appliedPoints: number;
    minPoints: number;
    /** Most points that can be redeemed in this cart now (0: not possible). */
    maxPoints: number;
    pointValueBani: number;
    /** Points this cart would earn when paid. */
    earnPoints: number;
  } | null;
};

const pick = <T extends { locale: string }>(rows: T[], locale: AppLocale): T | undefined =>
  rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === 'ro');

/** The default (first enabled) shipping method; checkout (S1.6) offers the full list. */
export async function defaultShipping(locale: AppLocale) {
  const m = await prisma.shippingMethod.findFirst({
    where: { enabled: true },
    orderBy: { position: 'asc' },
    include: { translations: true },
  });
  if (!m) return null;
  return {
    rule: { priceBani: m.priceBani, freeOverBani: m.freeOverBani },
    name: pick(m.translations, locale)?.name ?? m.code,
    minDays: m.minDays,
    maxDays: m.maxDays,
  };
}

export async function getCartView(
  token: string | null,
  locale: AppLocale,
  now = new Date(),
): Promise<CartView | null> {
  const cart = token
    ? await prisma.cart.findUnique({
        where: { token },
        select: {
          couponCode: true,
          pointsToRedeem: true,
          customerId: true,
          items: {
            orderBy: { id: 'asc' },
            select: {
              quantity: true,
              product: {
                select: {
                  id: true,
                  sku: true,
                  brand: true,
                  status: true,
                  priceBani: true,
                  compareAtPriceBani: true,
                  supplierStock: true,
                  stockBuffer: true,
                  translations: { select: { locale: true, name: true, slug: true } },
                  images: {
                    orderBy: { position: 'asc' },
                    take: 1,
                    select: { url: true, translations: { select: { locale: true, alt: true } } },
                  },
                  attributeValues: {
                    where: { attribute: { key: { in: ['color', 'size'] } } },
                    select: {
                      attribute: { select: { key: true, position: true } },
                      option: {
                        select: { translations: { select: { locale: true, name: true } } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      })
    : null;
  if (!cart) return null;

  const [shipping, settings] = await Promise.all([
    defaultShipping(locale),
    getSettings(['vat.mode', 'vat.rateBps', 'vat.note.' + locale]),
  ]);

  // Active promotions are resolved now: the cart always shows (and the order takes) the current price.
  const sales = await resolveSalePrices(
    cart.items.map((it) => it.product.id),
    locale,
    now,
  );
  const items = cart.items.map((it) => {
    const p = it.product;
    const sale = sales.get(p.id);
    const t = pick(p.translations, locale);
    const variant = [...p.attributeValues]
      .sort((a, b) => a.attribute.position - b.attribute.position)
      .map((v) => (v.option ? (pick(v.option.translations, locale)?.name ?? '') : ''))
      .filter(Boolean)
      .join(' · ');
    const img = p.images[0];
    return {
      productId: p.id,
      name: t?.name ?? p.sku,
      brand: p.brand,
      sku: p.sku,
      slug: t?.slug ?? '',
      imageUrl: img?.url ?? null,
      imageAlt: img ? (pick(img.translations, locale)?.alt ?? '') : '',
      variant,
      quantity: it.quantity,
      unitPriceBani: sale?.priceBani ?? p.priceBani,
      compareAtBani: sale ? sale.compareAtBani : p.compareAtPriceBani,
      available: p.status === 'ACTIVE' ? availableQuantity(p.supplierStock, p.stockBuffer) : 0,
    };
  });
  const priced = priceCart(items, shipping?.rule ?? null);
  const tiers: VolumeTier[] = await loadVolumeTiers();
  const vol = volumeDiscount(priced.subtotalBani, tiers);
  const upNext = nextTier(priced.subtotalBani, tiers);
  let coupon: AppliedCoupon | null = null;
  let couponProblem: CartView['couponProblem'] = null;
  if (cart.couponCode) {
    const r = await evaluateCartCoupon({
      rawCode: cart.couponCode,
      locale,
      lines: priced.lines.map((l) => ({
        productId: l.productId,
        lineTotalBani: l.lineTotalBani,
        onSale: sales.has(l.productId),
      })),
      volumeDiscountBani: vol.discountBani,
      customerId: cart.customerId,
      now,
    });
    if (r.ok) coupon = r.coupon;
    else couponProblem = { code: cart.couponCode, reason: r.reason, minCartBani: r.minCartBani };
  }
  // Loyalty points (step 4) come off what is left after the volume discount and the coupon.
  const cfg = await loadLoyaltyConfig();
  const goodsAfterCoupon = Math.max(
    0,
    priced.subtotalBani - vol.discountBani - (coupon?.discountBani ?? 0),
  );
  const balance = cfg.enabled && cart.customerId ? await getBalance(cart.customerId, now) : null;
  const availablePoints = balance?.state.available ?? 0;
  const applied = effectiveRedeem(cart.pointsToRedeem, goodsAfterCoupon, availablePoints, cfg);
  const totals = applyDiscountsToTotals(priced, shipping?.rule ?? null, {
    volumeDiscountBani: vol.discountBani,
    coupon,
    pointsDiscountBani: applied.discountBani,
  });
  const limits = redeemLimits(goodsAfterCoupon, availablePoints, cfg);
  const loyalty: CartView['loyalty'] = cfg.enabled
    ? {
        signedIn: !!cart.customerId,
        availablePoints,
        pendingPoints: balance?.state.pending ?? 0,
        appliedPoints: applied.points,
        minPoints: limits.minPoints,
        maxPoints: limits.maxPoints,
        pointValueBani: cfg.pointValueBani,
        earnPoints: pointsEarned(totals.totalBani, cfg),
      }
    : null;
  const lines: CartViewLine[] = items.map((it, i) => {
    const l = totals.lines[i]!;
    return {
      ...it,
      lineTotalBani: l.lineTotalBani,
      effectiveQuantity: l.effectiveQuantity,
      issue: l.issue,
    };
  });
  const mode = isVatMode(settings['vat.mode']) ? settings['vat.mode'] : 'HU_SUBJECT_EXEMPT';
  const override = settings['vat.note.' + locale];
  return {
    lines,
    totals,
    shipping: shipping
      ? { name: shipping.name, minDays: shipping.minDays, maxDays: shipping.maxDays }
      : null,
    vat: vatDisplay(mode, asInt(settings['vat.rateBps'], 2100)),
    vatNoteOverride: typeof override === 'string' && override ? override : null,
    volume: {
      percentBps: vol.tier?.percentBps ?? null,
      next: upNext
        ? {
            percentBps: upNext.tier.percentBps,
            minCartBani: upNext.tier.minCartBani,
            remainingBani: upNext.remainingBani,
          }
        : null,
    },
    coupon,
    couponProblem,
    loyalty,
  };
}
