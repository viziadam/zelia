import type { PrismaClient } from '../../src/generated/prisma/client';

const DAY = 86_400_000;

/**
 * Demo promotions. The active one targets a single product group that no test
 * relies on for prices, the scheduled one only shows up in the admin list.
 */
export async function seedPromotions(prisma: PrismaClient, now: Date): Promise<void> {
  await prisma.promotion.create({
    data: {
      type: 'PERCENT',
      value: 1500,
      startsAt: new Date(now.getTime() - 2 * DAY),
      endsAt: new Date(now.getTime() + 5 * DAY),
      showCountdown: true,
      translations: {
        create: [
          { locale: 'ro', name: 'Oferta weekendului', badgeText: 'Weekend' },
          { locale: 'hu', name: 'Hétvégi ajánlat', badgeText: 'Hétvége' },
          { locale: 'en', name: 'Weekend offer', badgeText: 'Weekend' },
        ],
      },
      targets: { create: [{ variantGroupCode: 'WKND45' }] },
    },
  });
  await prisma.promotion.create({
    data: {
      type: 'PERCENT',
      value: 2500,
      startsAt: new Date(now.getTime() + 30 * DAY),
      endsAt: new Date(now.getTime() + 33 * DAY),
      showCountdown: true,
      translations: {
        create: [
          { locale: 'ro', name: 'Black Friday', badgeText: 'Black Friday' },
          { locale: 'hu', name: 'Black Friday', badgeText: 'Black Friday' },
          { locale: 'en', name: 'Black Friday', badgeText: 'Black Friday' },
        ],
      },
      targets: { create: [{ variantGroupCode: 'AERO40' }] },
    },
  });
}

/** Demo coupons for the cart: a welcome percentage and a free-shipping code. */
export async function seedCoupons(prisma: PrismaClient, now: Date): Promise<void> {
  await prisma.coupon.create({
    data: {
      code: 'WELCOME10',
      type: 'PERCENT',
      value: 1000,
      minCartBani: 10_000,
      maxPerCustomer: 1,
      combinable: false,
      translations: {
        create: [
          { locale: 'ro', description: '10% reducere la prima comandă' },
          { locale: 'hu', description: '10% kedvezmény az első rendelésre' },
          { locale: 'en', description: '10% off your first order' },
        ],
      },
    },
  });
  await prisma.coupon.create({
    data: {
      code: 'LIVRARE0',
      type: 'FREE_SHIPPING',
      value: 0,
      endsAt: new Date(now.getTime() + 60 * DAY),
      combinable: true,
      translations: {
        create: [
          { locale: 'ro', description: 'Livrare gratuită' },
          { locale: 'hu', description: 'Ingyenes szállítás' },
          { locale: 'en', description: 'Free shipping' },
        ],
      },
    },
  });
}
