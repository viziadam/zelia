import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  validatePassword,
  type AddressData,
  type ProfileData,
  type RegistrationData,
} from '@/domain/account';
import { clampQuantity, MAX_CART_LINES } from '@/domain/cart';
import { availableQuantity } from '@/domain/stock';
import type { Prisma } from '@/generated/prisma/client';
import type { AppLocale } from '@/i18n/routing';
import { resolveTrackingUrl } from '@/domain/order-tracking';
import { prisma } from '@/server/db';
import { getGlsTrackingTemplate } from '@/server/store-settings';
import { grantRegistrationBonus } from '@/server/loyalty';
import { syncCustomerPreference } from '@/server/newsletter';

const BCRYPT_ROUNDS = 12;
// Keeps the response time of an unknown address close to a real one.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', BCRYPT_ROUNDS);

export const MAX_ADDRESSES = 10;

// ───────────── Registration and sign-in ─────────────

export type RegisterResult = { ok: true; id: string } | { ok: false; code: 'email_taken' };

/** Creates the account and logs the consent to the terms and privacy policy (with the exact text shown). */
export async function registerCustomer(args: {
  data: RegistrationData;
  locale: AppLocale;
  consentText: string;
  newsletter?: boolean;
}): Promise<RegisterResult> {
  const { data, locale, consentText } = args;
  const passwordHash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  try {
    const customer = await prisma.$transaction(async (tx) => {
      const created = await tx.customer.create({
        data: {
          email: data.email,
          passwordHash,
          firstName: data.firstName,
          lastName: data.lastName,
          locale,
          newsletterOptIn: args.newsletter === true,
        },
      });
      await tx.consentLog.createMany({
        data: (['TERMS', 'PRIVACY'] as const).map((kind) => ({
          subject: created.id,
          kind,
          granted: true,
          text: consentText,
          locale,
        })),
      });
      await grantRegistrationBonus(tx, created.id);
      return created;
    });
    return { ok: true, id: customer.id };
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return { ok: false, code: 'email_taken' };
    throw e;
  }
}

export async function verifyCustomerLogin(
  email: string,
  password: string,
): Promise<{ id: string; email: string } | null> {
  const customer = await prisma.customer.findUnique({ where: { email } });
  if (!customer || !customer.passwordHash || customer.anonymizedAt) {
    await bcrypt.compare(password, DUMMY_HASH);
    return null;
  }
  return (await bcrypt.compare(password, customer.passwordHash))
    ? { id: customer.id, email: customer.email }
    : null;
}

// ───────────── Password reset ─────────────

export const RESET_TOKEN_MINUTES = 60;
const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/**
 * Creates a one-time reset token for the address, or null when there is no such account (the caller
 * answers the same either way). Only the hash is stored; older unused tokens are void.
 */
export async function createPasswordReset(
  email: string,
  now = new Date(),
): Promise<{
  token: string;
  customer: { id: string; firstName: string | null; locale: AppLocale };
} | null> {
  const customer = await prisma.customer.findUnique({ where: { email } });
  if (!customer?.passwordHash || customer.anonymizedAt) return null;
  const token = randomBytes(32).toString('base64url');
  await prisma.$transaction([
    prisma.passwordResetToken.deleteMany({ where: { customerId: customer.id, usedAt: null } }),
    prisma.passwordResetToken.create({
      data: {
        customerId: customer.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + RESET_TOKEN_MINUTES * 60_000),
      },
    }),
  ]);
  return {
    token,
    customer: { id: customer.id, firstName: customer.firstName, locale: customer.locale },
  };
}

export async function isResetTokenValid(token: string, now = new Date()): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return false;
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
  });
  return Boolean(row && !row.usedAt && row.expiresAt > now);
}

export type ResetResult = 'ok' | 'invalid_token' | 'too_short' | 'too_long' | 'same_as_email';

export async function resetPassword(
  token: string,
  password: string,
  now = new Date(),
): Promise<ResetResult> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return 'invalid_token';
  const row = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { customer: { select: { email: true } } },
  });
  if (!row || row.usedAt || row.expiresAt <= now) return 'invalid_token';
  const weak = validatePassword(password, row.customer.email);
  if (weak) return weak;
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  return prisma.$transaction(async (tx) => {
    // Only the first of two simultaneous uses wins.
    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: now },
    });
    if (claimed.count === 0) return 'invalid_token' as const;
    await tx.customer.update({
      where: { id: row.customerId },
      data: { passwordHash, emailVerifiedAt: now },
    });
    await tx.passwordResetToken.deleteMany({ where: { customerId: row.customerId, usedAt: null } });
    return 'ok' as const;
  });
}

// ───────────── Cart merge ─────────────

/**
 * Called after a sign-in or registration. The guest cart (cookie token) becomes the customer's cart and
 * absorbs the lines of any cart the customer left behind (e.g. on another device). Returns the token the
 * browser should keep: the guest token, or the customer's latest cart when the browser had none.
 */
export async function mergeCartsOnLogin(
  customerId: string,
  guestToken: string | null,
): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    const others = await tx.cart.findMany({
      where: { customerId, ...(guestToken ? { token: { not: guestToken } } : {}) },
      orderBy: { updatedAt: 'desc' },
      include: { items: true },
    });
    const guest = guestToken
      ? await tx.cart.findUnique({ where: { token: guestToken }, include: { items: true } })
      : null;
    // A guest cart that already belongs to somebody else is left alone.
    const target = guest && (!guest.customerId || guest.customerId === customerId) ? guest : null;
    if (!target) return others[0]?.token ?? null;

    const lines = new Map(target.items.map((i) => [i.productId, i.quantity]));
    for (const cart of others)
      for (const item of cart.items)
        lines.set(item.productId, (lines.get(item.productId) ?? 0) + item.quantity);
    const products = await tx.product.findMany({
      where: { id: { in: [...lines.keys()] }, status: 'ACTIVE' },
      select: { id: true, supplierStock: true, stockBuffer: true },
    });
    const stock = new Map(
      products.map((p) => [p.id, availableQuantity(p.supplierStock, p.stockBuffer)]),
    );
    let kept = 0;
    for (const [productId, quantity] of lines) {
      const available = stock.get(productId);
      if (available === undefined || kept >= MAX_CART_LINES) continue;
      // A sold-out line stays as it is (the cart explains it); otherwise cap at stock.
      const next = available > 0 ? clampQuantity(quantity, available) : quantity;
      kept++;
      await tx.cartItem.upsert({
        where: { cartId_productId: { cartId: target.id, productId } },
        create: { cartId: target.id, productId, quantity: next },
        update: { quantity: next },
      });
    }
    if (others.length) await tx.cart.deleteMany({ where: { id: { in: others.map((c) => c.id) } } });
    await tx.cart.update({ where: { id: target.id }, data: { customerId } });
    return target.token;
  });
}

/** Links a cart to the signed-in customer (so it follows them to other devices). */
export async function attachCartToCustomer(token: string, customerId: string): Promise<void> {
  await prisma.cart.updateMany({ where: { token, customerId: null }, data: { customerId } });
}

// ───────────── Profile ─────────────

const NEWSLETTER_TEXT: Record<AppLocale, string> = {
  ro: 'Vreau să primesc newsletterul.',
  hu: 'Szeretnék hírlevelet kapni.',
  en: 'I want to receive the newsletter.',
};

export async function updateProfile(customerId: string, data: ProfileData): Promise<void> {
  const before = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    select: { newsletterOptIn: true, email: true },
  });
  await prisma.$transaction(async (tx) => {
    await tx.customer.update({
      where: { id: customerId },
      data: {
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        locale: data.locale,
        newsletterOptIn: data.newsletter,
      },
    });
    if (before.newsletterOptIn !== data.newsletter) {
      await tx.consentLog.create({
        data: {
          subject: customerId,
          kind: 'NEWSLETTER',
          granted: data.newsletter,
          text: NEWSLETTER_TEXT[data.locale],
          locale: data.locale,
        },
      });
    }
  });
  if (before.newsletterOptIn !== data.newsletter) {
    // the list follows the account setting: on starts the double opt-in, off unsubscribes
    await syncCustomerPreference({
      email: before.email,
      locale: data.locale,
      wanted: data.newsletter,
      source: 'account',
    });
  }
}

// ───────────── Addresses ─────────────

export type AddressFailure = 'not_found' | 'too_many';

export async function saveAddress(
  customerId: string,
  data: AddressData,
  addressId?: string,
): Promise<{ ok: true; id: string } | { ok: false; code: AddressFailure }> {
  return prisma.$transaction(async (tx) => {
    const count = await tx.address.count({ where: { customerId } });
    let id = addressId;
    if (addressId) {
      const own = await tx.address.findFirst({ where: { id: addressId, customerId } });
      if (!own) return { ok: false as const, code: 'not_found' as const };
    } else if (count >= MAX_ADDRESSES) {
      return { ok: false as const, code: 'too_many' as const };
    }
    // The first address is always the default.
    const isDefault = data.isDefault || (!addressId && count === 0);
    if (isDefault)
      await tx.address.updateMany({ where: { customerId }, data: { isDefault: false } });
    const fields = { ...data, isDefault };
    if (addressId) await tx.address.update({ where: { id: addressId }, data: fields });
    else id = (await tx.address.create({ data: { ...fields, customerId } })).id;
    return { ok: true as const, id: id! };
  });
}

export async function deleteAddress(customerId: string, addressId: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const own = await tx.address.findFirst({ where: { id: addressId, customerId } });
    if (!own) return false;
    await tx.address.delete({ where: { id: addressId } });
    if (own.isDefault) {
      const next = await tx.address.findFirst({
        where: { customerId },
        orderBy: { createdAt: 'asc' },
      });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
    return true;
  });
}

export const listAddresses = (customerId: string) =>
  prisma.address.findMany({
    where: { customerId },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
  });

// ───────────── Wishlist ─────────────

export async function wishlistProductIds(customerId: string): Promise<string[]> {
  const rows = await prisma.wishlistItem.findMany({
    where: { wishlist: { customerId }, product: { status: 'ACTIVE' } },
    orderBy: { addedAt: 'desc' },
    select: { productId: true },
  });
  return rows.map((r) => r.productId);
}

/** Adds or removes a product; returns whether it is now a favourite, or null for an unknown product. */
export async function toggleWishlist(
  customerId: string,
  productId: string,
  want?: boolean,
): Promise<boolean | null> {
  const product = await prisma.product.findFirst({
    where: { id: productId, status: 'ACTIVE' },
    select: { id: true },
  });
  if (!product) return null;
  const wishlist = await prisma.wishlist.upsert({
    where: { customerId },
    create: { customerId },
    update: {},
  });
  const key = { wishlistId_productId: { wishlistId: wishlist.id, productId } };
  const exists = await prisma.wishlistItem.findUnique({ where: key });
  const next = want ?? !exists;
  if (next && !exists) {
    await prisma.wishlistItem.create({ data: { wishlistId: wishlist.id, productId } });
  } else if (!next && exists) {
    await prisma.wishlistItem.delete({ where: key });
  }
  return next;
}

// ───────────── Orders ─────────────

export const listCustomerOrders = async (customerId: string) => {
  const glsTemplate = await getGlsTrackingTemplate();
  const orders = await prisma.order.findMany({
    where: { customerId },
    orderBy: { placedAt: 'desc' },
    take: 100,
    select: {
      publicId: true,
      number: true,
      status: true,
      paymentStatus: true,
      paymentMethod: true,
      totalBani: true,
      placedAt: true,
      trackingNumber: true,
      trackingUrl: true,
      carrier: true,
      items: { select: { name: true, imageUrl: true, quantity: true }, orderBy: { id: 'asc' } },
    },
  });
  // The link the customer follows: the stored one, or the GLS link built from the tracking number.
  return orders.map((o) => ({ ...o, trackingUrl: resolveTrackingUrl(o, glsTemplate) }));
};

export const getCustomerOrder = async (customerId: string, publicId: string) => {
  const order = await prisma.order.findFirst({
    where: { customerId, publicId },
    include: { items: { orderBy: { id: 'asc' } } },
  });
  if (!order) return null;
  return { ...order, trackingUrl: resolveTrackingUrl(order, await getGlsTrackingTemplate()) };
};

// ───────────── GDPR ─────────────

/** Everything we hold about the customer, as a plain JSON-able object (no internal notes, no secrets). */
export async function exportCustomerData(customerId: string): Promise<Prisma.InputJsonObject> {
  const customer = await prisma.customer.findUniqueOrThrow({
    where: { id: customerId },
    include: {
      addresses: true,
      wishlist: { include: { items: { include: { product: { select: { sku: true } } } } } },
      orders: { include: { items: true }, orderBy: { placedAt: 'asc' } },
      loyalty: { include: { entries: true } },
      reviews: true,
    },
  });
  const consents = await prisma.consentLog.findMany({
    where: { subject: { in: [customer.id, customer.email] } },
    orderBy: { createdAt: 'asc' },
  });
  const iso = (d: Date | null) => (d ? d.toISOString() : null);
  return JSON.parse(
    JSON.stringify({
      exportedAt: new Date().toISOString(),
      account: {
        id: customer.id,
        email: customer.email,
        firstName: customer.firstName,
        lastName: customer.lastName,
        phone: customer.phone,
        language: customer.locale,
        newsletter: customer.newsletterOptIn,
        createdAt: iso(customer.createdAt),
      },
      addresses: customer.addresses.map((a) => ({
        firstName: a.firstName,
        lastName: a.lastName,
        phone: a.phone,
        county: a.county,
        city: a.city,
        street: a.street,
        details: a.details,
        postalCode: a.postalCode,
        isDefault: a.isDefault,
      })),
      orders: customer.orders.map((o) => ({
        number: o.number,
        status: o.status,
        placedAt: iso(o.placedAt),
        email: o.email,
        phone: o.phone,
        shipping: {
          name: `${o.shipFirstName} ${o.shipLastName}`,
          county: o.shipCounty,
          city: o.shipCity,
          street: o.shipStreet,
          details: o.shipDetails,
          postalCode: o.shipPostalCode,
        },
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        currency: o.currency,
        subtotalBani: o.subtotalBani,
        shippingBani: o.shippingBani,
        codFeeBani: o.codFeeBani,
        totalBani: o.totalBani,
        trackingNumber: o.trackingNumber,
        items: o.items.map((i) => ({
          sku: i.sku,
          name: i.name,
          quantity: i.quantity,
          unitPriceBani: i.unitPriceBani,
          lineTotalBani: i.lineTotalBani,
        })),
      })),
      favorites: customer.wishlist?.items.map((i) => i.product.sku) ?? [],
      loyaltyPoints: customer.loyalty
        ? customer.loyalty.entries.map((e) => ({
            type: e.type,
            points: e.points,
            createdAt: iso(e.createdAt),
          }))
        : [],
      reviews: customer.reviews.map((r) => ({ id: r.id, createdAt: iso(r.createdAt) })),
      consents: consents.map((c) => ({
        kind: c.kind,
        granted: c.granted,
        text: c.text,
        at: iso(c.createdAt),
      })),
    }),
  );
}

export async function requestDeletion(customerId: string, cancel = false): Promise<void> {
  await prisma.customer.update({
    where: { id: customerId },
    data: { deletionRequestedAt: cancel ? null : new Date() },
  });
}

/**
 * Anonymises an account (admin action after a deletion request, SPEC 5.x). Personal data on the account
 * is removed; orders are kept because accounting law requires it, but are detached from the account.
 */
export async function anonymizeCustomer(customerId: string, now = new Date()): Promise<void> {
  await prisma.$transaction([
    prisma.address.deleteMany({ where: { customerId } }),
    prisma.wishlist.deleteMany({ where: { customerId } }),
    prisma.passwordResetToken.deleteMany({ where: { customerId } }),
    prisma.cart.deleteMany({ where: { customerId } }),
    prisma.order.updateMany({ where: { customerId }, data: { customerId: null } }),
    prisma.customer.update({
      where: { id: customerId },
      data: {
        email: `deleted-${customerId}@anonymized.invalid`,
        passwordHash: null,
        firstName: null,
        lastName: null,
        phone: null,
        tags: [],
        newsletterOptIn: false,
        anonymizedAt: now,
        deletionRequestedAt: null,
      },
    }),
  ]);
}
