import type { OrderAttribution } from '@/domain/growth/attribution';
import { syncCustomerPreference } from '@/server/newsletter';
import { resolveSalePrices } from '@/server/promotions';
import { randomBytes } from 'node:crypto';
import { priceCart } from '@/domain/cart';
import { shippingCost } from '@/domain/cart';
import { checkoutTotals, type CheckoutData } from '@/domain/checkout';
import { estimateDelivery } from '@/domain/delivery';
import { volumeDiscount } from '@/domain/volume-discount';
import { availableQuantity } from '@/domain/stock';
import { isVatMode, vatIncludedBani } from '@/domain/vat';
import type { AppLocale } from '@/i18n/routing';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { evaluateCartCoupon, type AppliedCoupon } from '@/server/coupons';
import { prisma } from '@/server/db';
import { accrueOrderPoints, quoteRedeem, recordRedeem, type RedeemQuote } from '@/server/loyalty';
import { consentTexts } from '@/server/legal/consent';
import { asInt, getSettings } from '@/server/settings';
import { loadVolumeTiers } from '@/server/volume-discount';
import { getHolidays } from '@/server/store-settings';

export type PlaceOrderFailure =
  | 'empty_cart'
  | 'cart_issues'
  | 'invalid_shipping'
  | 'invalid_payment'
  | 'coupon_invalid'
  | 'points_invalid'
  | 'conflict';

export type PlaceOrderResult =
  { ok: true; publicId: string; number: number } | { ok: false; code: PlaceOrderFailure };

class Failure extends Error {
  constructor(readonly code: PlaceOrderFailure) {
    super(code);
  }
}

const pick = <T extends { locale: string }>(rows: T[], locale: AppLocale): T | undefined =>
  rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === 'ro');

export const newPublicId = (): string => randomBytes(12).toString('base64url');

/**
 * Turns the cart behind `token` into an order, in one transaction. Prices, stock, shipping and the
 * VAT mode are read again here – nothing the browser sent is trusted. The cart is deleted inside the
 * same transaction, so a double submit can create at most one order.
 */
export async function placeOrder(args: {
  token: string;
  locale: AppLocale;
  data: CheckoutData;
  /** Translated VAT note for the order's language (snapshot). */
  vatNote: string;
  /** Card payments are enabled by the card slice once Stripe is configured. */
  cardEnabled?: boolean;
  /** The signed-in customer, when there is one; guest orders have none. */
  customerId?: string | null;
  /** First-touch attribution of the visit (S6.3), already cleaned and classified. */
  attribution?: OrderAttribution;
  now?: Date;
}): Promise<PlaceOrderResult> {
  const { token, locale, data, vatNote, now = new Date() } = args;
  try {
    const placed = await prisma.$transaction(async (tx) => {
      const cart = await tx.cart.findUnique({
        where: { token },
        include: {
          items: {
            orderBy: { id: 'asc' },
            include: {
              product: {
                include: {
                  translations: true,
                  images: { orderBy: { position: 'asc' }, take: 1 },
                  packaging: true,
                  attributeValues: {
                    where: { attribute: { key: { in: ['color', 'size'] } } },
                    include: {
                      attribute: { select: { position: true } },
                      option: { include: { translations: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (!cart || cart.items.length === 0) throw new Failure('empty_cart');

      // Same resolution as the cart view: the order is charged the promotion price in force right now.
      const sales = await resolveSalePrices(
        cart.items.map((it) => it.productId),
        locale,
        now,
      );
      const lines = cart.items.map((it) => ({
        productId: it.productId,
        quantity: it.quantity,
        unitPriceBani: sales.get(it.productId)?.priceBani ?? it.product.priceBani,
        compareAtBani: sales.has(it.productId)
          ? sales.get(it.productId)!.compareAtBani
          : it.product.compareAtPriceBani,
        available:
          it.product.status === 'ACTIVE'
            ? availableQuantity(it.product.supplierStock, it.product.stockBuffer)
            : 0,
      }));

      const method = await tx.shippingMethod.findFirst({
        where: { code: data.shippingMethod, enabled: true },
        include: { translations: true },
      });
      if (!method) throw new Failure('invalid_shipping');
      const payment = await tx.paymentOption.findUnique({ where: { method: data.paymentMethod } });
      if (!payment?.enabled || (data.paymentMethod === 'CARD' && !args.cardEnabled))
        throw new Failure('invalid_payment');

      const priced = priceCart(lines, null);
      if (priced.hasIssues) throw new Failure('cart_issues');
      if (priced.itemCount === 0) throw new Failure('empty_cart');

      // The coupon is judged again here, with the customer's e-mail and the coupon row locked, so the
      // usage limits hold even when two orders are placed at the same moment.
      // Step 2 of the discount order: the volume tier reached by the goods total.
      const volume = volumeDiscount(priced.subtotalBani, await loadVolumeTiers());
      let coupon: AppliedCoupon | null = null;
      if (cart.couponCode) {
        const r = await evaluateCartCoupon({
          rawCode: cart.couponCode,
          locale,
          lines: priced.lines.map((l) => ({
            productId: l.productId,
            lineTotalBani: l.lineTotalBani,
            onSale: sales.has(l.productId),
          })),
          volumeDiscountBani: volume.discountBani,
          email: data.email,
          customerId: args.customerId ?? null,
          now,
          db: tx,
          lock: true,
        });
        if (!r.ok) throw new Failure('coupon_invalid');
        coupon = r.coupon;
      }
      // Step 4: loyalty points, for a signed-in customer, against the goods left after volume and coupon.
      let redeem: RedeemQuote | null = null;
      if (args.customerId && cart.pointsToRedeem > 0) {
        redeem = await quoteRedeem(tx, {
          customerId: args.customerId,
          requested: cart.pointsToRedeem,
          goodsBani: Math.max(
            0,
            priced.subtotalBani - volume.discountBani - (coupon?.discountBani ?? 0),
          ),
          now,
        });
      }
      const totals = checkoutTotals(priced.subtotalBani, method, data.paymentMethod, {
        volumeDiscountBani: volume.discountBani,
        couponDiscountBani: coupon?.discountBani ?? 0,
        freeShippingCoupon: coupon?.freeShipping ?? false,
        pointsDiscountBani: redeem?.discountBani ?? 0,
      });
      // The quote and the totals use the same cap; a mismatch would mean the points were not honoured.
      if (redeem && totals.pointsDiscountBani !== redeem.discountBani)
        throw new Failure('points_invalid');

      const settings = await getSettings(['vat.mode', 'vat.rateBps']);
      const vatMode = isVatMode(settings['vat.mode']) ? settings['vat.mode'] : 'HU_SUBJECT_EXEMPT';
      const vatRateBps = asInt(settings['vat.rateBps'], 2100);

      const delivery = estimateDelivery({
        now,
        timeZone: SHOP_TIME_ZONE,
        cutoffTime: method.cutoffTime,
        handlingDays: method.handlingDays,
        minDays: method.minDays,
        maxDays: method.maxDays,
        holidays: await getHolidays(),
      });

      // Claim the cart: a concurrent submit of the same cart finds it gone and fails.
      const claimed = await tx.cart.deleteMany({ where: { id: cart.id } });
      if (claimed.count === 0) throw new Failure('conflict');

      const isCod = data.paymentMethod === 'COD';
      const order = await tx.order.create({
        data: {
          publicId: newPublicId(),
          // Cash on delivery needs no payment step: the order is confirmed at once.
          status: isCod ? 'CONFIRMED' : 'AWAITING_PAYMENT',
          locale,
          customerId: args.customerId ?? null,
          currency: 'RON',
          utmSource: args.attribution?.utmSource ?? null,
          utmMedium: args.attribution?.utmMedium ?? null,
          utmCampaign: args.attribution?.utmCampaign ?? null,
          channel: args.attribution?.channel ?? null,
          email: data.email,
          phone: data.phone,
          shipFirstName: data.firstName,
          shipLastName: data.lastName,
          shipCounty: data.county,
          shipCity: data.city,
          shipStreet: data.street,
          shipDetails: data.details,
          shipPostalCode: data.postalCode,
          vatMode,
          vatRateBps: vatMode === 'OSS_RO_21' ? vatRateBps : 0,
          vatNote,
          vatIncludedBani: vatIncludedBani(vatMode, vatRateBps, totals.totalBani),
          subtotalBani: priced.subtotalBani,
          shippingBani: totals.shippingBani,
          volumeDiscountBani: totals.volumeDiscountBani,
          couponCode: coupon?.code ?? null,
          couponDiscountBani: totals.couponDiscountBani,
          pointsDiscountBani: totals.pointsDiscountBani,
          codFeeBani: totals.codFeeBani,
          totalBani: totals.totalBani,
          paymentMethod: data.paymentMethod,
          paymentStatus: isCod ? 'COD' : 'PENDING',
          shippingMethodCode: method.code,
          shippingMethodName: pick(method.translations, locale)?.name ?? method.code,
          expectedDeliveryDate: new Date(`${delivery.to}T12:00:00Z`),
          termsAcceptedAt: now,
          newsletterOptIn: data.newsletter,
          placedAt: now,
          items: {
            create: cart.items.map((it, i) => {
              const p = it.product;
              const t = pick(p.translations, locale);
              const variant = [...p.attributeValues]
                .sort((a, b) => a.attribute.position - b.attribute.position)
                .map((v) => (v.option ? (pick(v.option.translations, locale)?.name ?? '') : ''))
                .filter(Boolean)
                .join(' · ');
              const line = priced.lines[i]!;
              return {
                productId: p.id,
                sku: p.sku,
                supplierSku: p.supplierSku,
                name: t?.name ?? p.sku,
                variantLabel: variant || null,
                imageUrl: p.images[0]?.url ?? null,
                quantity: line.effectiveQuantity,
                unitPriceBani: sales.get(p.id)?.priceBani ?? p.priceBani,
                unitCompareAtBani: sales.has(p.id)
                  ? sales.get(p.id)!.compareAtBani
                  : p.compareAtPriceBani,
                lineTotalBani: line.lineTotalBani,
                supplierPriceHuf: p.supplierPriceNetHuf,
                packagingSnapshot: p.packaging.map((x) => ({
                  material: x.material,
                  grams: x.grams,
                })),
              };
            }),
          },
          events: {
            create: {
              type: 'STATUS_CHANGE',
              toStatus: isCod ? 'CONFIRMED' : 'AWAITING_PAYMENT',
              message: isCod
                ? 'Order placed – cash on delivery, confirmed'
                : 'Order placed – awaiting card payment',
              actorType: 'customer',
            },
          },
        },
        select: { id: true, publicId: true, number: true },
      });
      if (redeem) await recordRedeem(tx, redeem, order.id, now);
      // Cash on delivery is confirmed at once, so its points are recorded now; card orders earn
      // them when the payment arrives.
      if (isCod && args.customerId) await accrueOrderPoints(tx, order.id, now);
      if (coupon) {
        await tx.couponRedemption.create({
          data: {
            couponId: coupon.id,
            orderId: order.id,
            customerId: args.customerId ?? null,
            email: data.email,
            // A free-shipping coupon is worth the shipping it waived.
            amountBani: coupon.freeShipping
              ? shippingCost(method, priced.subtotalBani)
              : totals.couponDiscountBani,
          },
        });
      }
      // The consent log keeps what the customer agreed to and the exact wording they saw (SPEC 8.1).
      const texts = consentTexts(locale);
      await tx.consentLog.createMany({
        data: [
          { kind: 'TERMS' as const, text: texts.terms },
          { kind: 'PRIVACY' as const, text: texts.terms },
          ...(data.newsletter ? [{ kind: 'NEWSLETTER' as const, text: texts.newsletter }] : []),
        ].map((c) => ({ subject: data.email, granted: true, locale, ...c })),
      });
      return { ok: true as const, publicId: order.publicId, number: order.number };
    });
    // the double opt-in mail goes out after the order is safe; a failure here never touches the order
    if (data.newsletter) {
      await syncCustomerPreference({ email: data.email, locale, wanted: true, source: 'checkout' });
    }
    return placed;
  } catch (e) {
    if (e instanceof Failure) return { ok: false, code: e.code };
    throw e;
  }
}
