import { randomBytes } from 'node:crypto';
import type { PrismaClient } from '../../src/generated/prisma/client';
import type { OrderStatus, PaymentMethod, PaymentStatus } from '../../src/generated/prisma/enums';

const DAY = 86_400_000;
const publicId = () => randomBytes(16).toString('base64url');
const NOTE_RO =
  'Prețul nu include TVA – vânzător scutit de TVA (regim de scutire pentru întreprinderi mici, Ungaria).';

type Spec = {
  customer?: { email: string; first: string; last: string; locale: 'ro' | 'hu' | 'en' };
  guest?: { email: string; first: string; last: string };
  locale: 'ro' | 'hu' | 'en';
  county: string;
  city: string;
  street: string;
  postalCode: string;
  phone: string;
  status: OrderStatus;
  payment: PaymentMethod;
  paymentStatus: PaymentStatus;
  daysAgo: number;
  items: { sku: string; qty: number }[];
  extra?: Record<string, unknown>;
  events: {
    daysAgo: number;
    type: 'STATUS_CHANGE' | 'EMAIL' | 'PAYMENT' | 'INTEGRATION' | 'NOTE' | 'SYSTEM';
    to?: OrderStatus;
    msg: string;
  }[];
};

const SPECS: Spec[] = [
  {
    customer: { email: 'ioana.popescu@example.com', first: 'Ioana', last: 'Popescu', locale: 'ro' },
    locale: 'ro',
    county: 'Cluj',
    city: 'Cluj-Napoca',
    street: 'Str. Memorandumului 12',
    postalCode: '400114',
    phone: '+40721000111',
    status: 'DELIVERED',
    payment: 'CARD',
    paymentStatus: 'PAID',
    daysAgo: 25,
    items: [
      { sku: 'PPB088-ALB-S', qty: 1 },
      { sku: 'LINA-NEG', qty: 1 },
    ],
    extra: {
      trackingNumber: 'TRK100200300RO',
      carrier: 'Curier',
      supplierExternalId: 'ZB-70011',
      shippedDaysAgo: 22,
      deliveredDaysAgo: 19,
    },
    events: [
      { daysAgo: 25, type: 'STATUS_CHANGE', to: 'NEW', msg: 'Order created' },
      { daysAgo: 25, type: 'PAYMENT', to: 'CONFIRMED', msg: 'Card payment confirmed' },
      { daysAgo: 25, type: 'INTEGRATION', to: 'FORWARDED', msg: 'Forwarded to supplier' },
      {
        daysAgo: 22,
        type: 'STATUS_CHANGE',
        to: 'SHIPPED',
        msg: 'Shipped, tracking TRK100200300RO',
      },
      { daysAgo: 19, type: 'STATUS_CHANGE', to: 'DELIVERED', msg: 'Delivered' },
    ],
  },
  {
    customer: {
      email: 'andrei.muresan@example.com',
      first: 'Andrei',
      last: 'Mureșan',
      locale: 'ro',
    },
    locale: 'ro',
    county: 'Iași',
    city: 'Iași',
    street: 'Bd. Carol I 45, Bl. B2, Sc. A, Ap. 12',
    postalCode: '700505',
    phone: '+40722000222',
    status: 'SHIPPED',
    payment: 'COD',
    paymentStatus: 'COD',
    daysAgo: 4,
    items: [
      { sku: 'URBAN-NEG', qty: 1 },
      { sku: 'COSM1-NEG', qty: 1 },
    ],
    extra: {
      trackingNumber: 'TRK200300400RO',
      carrier: 'Curier',
      supplierExternalId: 'ZB-70124',
      shippedDaysAgo: 2,
    },
    events: [
      { daysAgo: 4, type: 'STATUS_CHANGE', to: 'NEW', msg: 'Order created' },
      { daysAgo: 4, type: 'STATUS_CHANGE', to: 'CONFIRMED', msg: 'Cash on delivery confirmed' },
      { daysAgo: 4, type: 'INTEGRATION', to: 'FORWARDED', msg: 'Forwarded to supplier (email)' },
      { daysAgo: 2, type: 'STATUS_CHANGE', to: 'SHIPPED', msg: 'Shipped, tracking TRK200300400RO' },
    ],
  },
  {
    customer: {
      email: 'maria.dumitrescu@example.com',
      first: 'Maria',
      last: 'Dumitrescu',
      locale: 'hu',
    },
    locale: 'hu',
    county: 'București',
    city: 'București',
    street: 'Calea Victoriei 100',
    postalCode: '010066',
    phone: '+40723000333',
    status: 'CONFIRMED',
    payment: 'CARD',
    paymentStatus: 'PAID',
    daysAgo: 1,
    items: [{ sku: 'SETABS3-NEG', qty: 1 }],
    extra: { forwardAttempts: 5, forwardError: 'SMTP timeout after 5 attempts' },
    events: [
      { daysAgo: 1, type: 'STATUS_CHANGE', to: 'NEW', msg: 'Order created' },
      { daysAgo: 1, type: 'PAYMENT', to: 'CONFIRMED', msg: 'Card payment confirmed' },
      { daysAgo: 1, type: 'INTEGRATION', msg: 'Forwarding failed: SMTP timeout (attempt 5/5)' },
    ],
  },
  {
    customer: { email: 'elena.ionescu@example.com', first: 'Elena', last: 'Ionescu', locale: 'en' },
    locale: 'en',
    county: 'Timiș',
    city: 'Timișoara',
    street: 'Str. Alba Iulia 7',
    postalCode: '300001',
    phone: '+40724000444',
    status: 'FORWARDED',
    payment: 'CARD',
    paymentStatus: 'PAID',
    daysAgo: 2,
    items: [{ sku: 'ELARA-MAR', qty: 1 }],
    extra: { supplierExternalId: 'ZB-77231' },
    events: [
      { daysAgo: 2, type: 'STATUS_CHANGE', to: 'NEW', msg: 'Order created' },
      { daysAgo: 2, type: 'PAYMENT', to: 'CONFIRMED', msg: 'Card payment confirmed' },
      { daysAgo: 2, type: 'INTEGRATION', to: 'FORWARDED', msg: 'Forwarded to supplier' },
    ],
  },
  {
    guest: { email: 'radu.stan@example.com', first: 'Radu', last: 'Stan' },
    locale: 'ro',
    county: 'Brașov',
    city: 'Brașov',
    street: 'Str. Republicii 20',
    postalCode: '500030',
    phone: '+40725000555',
    status: 'AWAITING_PAYMENT',
    payment: 'CARD',
    paymentStatus: 'PENDING',
    daysAgo: 0,
    items: [{ sku: 'MILA-NEG', qty: 1 }],
    events: [
      {
        daysAgo: 0,
        type: 'STATUS_CHANGE',
        to: 'AWAITING_PAYMENT',
        msg: 'Waiting for card payment',
      },
    ],
  },
  {
    customer: { email: 'ioana.popescu@example.com', first: 'Ioana', last: 'Popescu', locale: 'ro' },
    locale: 'ro',
    county: 'Cluj',
    city: 'Cluj-Napoca',
    street: 'Str. Memorandumului 12',
    postalCode: '400114',
    phone: '+40721000111',
    status: 'CANCELLED',
    payment: 'COD',
    paymentStatus: 'COD',
    daysAgo: 9,
    items: [{ sku: 'WKND45-NEG', qty: 1 }],
    extra: { cancelledDaysAgo: 8 },
    events: [
      { daysAgo: 9, type: 'STATUS_CHANGE', to: 'NEW', msg: 'Order created' },
      {
        daysAgo: 8,
        type: 'STATUS_CHANGE',
        to: 'CANCELLED',
        msg: 'Cancelled at the customer’s request',
      },
    ],
  },
];

export async function seedOrders(prisma: PrismaClient, now: Date): Promise<void> {
  const ship = await prisma.shippingMethod.findUniqueOrThrow({
    where: { code: 'courier' },
    include: { translations: true },
  });
  const customers = new Map<string, string>();

  for (const spec of SPECS) {
    const who = spec.customer ?? spec.guest!;
    let customerId: string | null = null;
    if (spec.customer) {
      customerId =
        customers.get(spec.customer.email) ??
        (
          await prisma.customer.create({
            data: {
              email: spec.customer.email,
              firstName: spec.customer.first,
              lastName: spec.customer.last,
              locale: spec.customer.locale,
              phone: spec.phone,
              emailVerifiedAt: now,
            },
          })
        ).id;
      customers.set(spec.customer.email, customerId);
    }

    const products = await prisma.product.findMany({
      where: { sku: { in: spec.items.map((i) => i.sku) } },
      include: {
        translations: true,
        packaging: true,
        images: { orderBy: { position: 'asc' }, take: 1 },
      },
    });
    const lines = spec.items.map((i) => {
      const p = products.find((x) => x.sku === i.sku)!;
      return { p, qty: i.qty, line: p.priceBani * i.qty };
    });
    const subtotal = lines.reduce((s, l) => s + l.line, 0);
    const shipping =
      ship.freeOverBani != null && subtotal >= ship.freeOverBani ? 0 : ship.priceBani;
    const codFee = spec.payment === 'COD' ? ship.codFeeBani : 0;
    const total = subtotal + shipping + codFee;
    const earned = spec.paymentStatus === 'PAID' ? Math.floor((total * 200) / 100_000) : 0; // 2% of paid, 1 point = 0.10 RON
    const at = (d: number) => new Date(now.getTime() - d * DAY);
    const extra = (spec.extra ?? {}) as Record<string, number | string | undefined>;

    const order = await prisma.order.create({
      data: {
        publicId: publicId(),
        status: spec.status,
        customerId,
        locale: spec.locale,
        email: who.email,
        phone: spec.phone,
        shipFirstName: spec.customer?.first ?? spec.guest!.first,
        shipLastName: spec.customer?.last ?? spec.guest!.last,
        shipCounty: spec.county,
        shipCity: spec.city,
        shipStreet: spec.street,
        shipPostalCode: spec.postalCode,
        vatMode: 'HU_SUBJECT_EXEMPT',
        vatRateBps: 0,
        vatNote: NOTE_RO,
        subtotalBani: subtotal,
        shippingBani: shipping,
        codFeeBani: codFee,
        totalBani: total,
        paymentMethod: spec.payment,
        paymentStatus: spec.paymentStatus,
        stripePaymentIntentId:
          spec.payment === 'CARD' && spec.paymentStatus === 'PAID'
            ? `pi_seed_${randomBytes(6).toString('hex')}`
            : null,
        shippingMethodCode: ship.code,
        shippingMethodName: ship.translations.find((t) => t.locale === spec.locale)!.name,
        expectedDeliveryDate: at(spec.daysAgo - 4),
        pointsEarned: earned,
        supplierExternalId: (extra.supplierExternalId as string) ?? null,
        supplierForwardedAt: extra.supplierExternalId ? at(spec.daysAgo) : null,
        forwardAttempts: (extra.forwardAttempts as number) ?? (extra.supplierExternalId ? 1 : 0),
        forwardError: (extra.forwardError as string) ?? null,
        trackingNumber: (extra.trackingNumber as string) ?? null,
        carrier: (extra.carrier as string) ?? null,
        termsAcceptedAt: at(spec.daysAgo),
        placedAt: at(spec.daysAgo),
        createdAt: at(spec.daysAgo),
        paidAt: spec.paymentStatus === 'PAID' ? at(spec.daysAgo) : null,
        shippedAt: extra.shippedDaysAgo != null ? at(extra.shippedDaysAgo as number) : null,
        deliveredAt: extra.deliveredDaysAgo != null ? at(extra.deliveredDaysAgo as number) : null,
        cancelledAt: extra.cancelledDaysAgo != null ? at(extra.cancelledDaysAgo as number) : null,
        items: {
          create: lines.map(({ p, qty, line }) => ({
            productId: p.id,
            sku: p.sku,
            supplierSku: p.supplierSku,
            name: p.translations.find((t) => t.locale === spec.locale)!.name,
            imageUrl: p.images[0]?.url ?? null,
            quantity: qty,
            unitPriceBani: p.priceBani,
            unitCompareAtBani: p.compareAtPriceBani,
            lineTotalBani: line,
            supplierPriceHuf: p.supplierPriceGrossHuf,
            packagingSnapshot: p.packaging.map((x) => ({ material: x.material, grams: x.grams })),
          })),
        },
        events: {
          create: spec.events.map((e) => ({
            type: e.type,
            toStatus: e.to ?? null,
            message: e.msg,
            actorType: e.type === 'STATUS_CHANGE' && e.to === 'CANCELLED' ? 'customer' : 'system',
            createdAt: at(e.daysAgo),
          })),
        },
      },
    });

    if (customerId && earned > 0) {
      const account = await prisma.loyaltyAccount.upsert({
        where: { customerId },
        update: {},
        create: { customerId },
      });
      const delivered = extra.deliveredDaysAgo != null;
      await prisma.loyaltyLedgerEntry.create({
        data: {
          accountId: account.id,
          type: delivered ? 'EARN_AVAILABLE' : 'EARN_PENDING',
          points: earned,
          orderId: order.id,
          availableAt: delivered ? at((extra.deliveredDaysAgo as number) - 14) : null,
          createdAt: at(spec.daysAgo),
        },
      });
    }
  }
}
