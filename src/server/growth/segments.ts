import {
  DEFAULT_SOFT_OPT_IN,
  buildSegment,
  parseDefinition,
  type Contact,
  type ConsentContext,
  type SegmentDefinition,
  type SegmentResult,
  type SoftOptIn,
} from '@/domain/growth/segments';
import { NON_SALE_STATUSES } from '@/domain/dashboard';
import { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';

const SOFT_KEY = 'marketing.softOptIn';
const DAY = 86_400_000;

export async function getSoftOptIn(): Promise<SoftOptIn> {
  const row = await prisma.setting.findUnique({ where: { key: SOFT_KEY } });
  const v = row?.value as Partial<SoftOptIn> | null;
  return {
    enabled: v?.enabled === true,
    maxMonths:
      typeof v?.maxMonths === 'number' && v.maxMonths >= 1 && v.maxMonths <= 36
        ? v.maxMonths
        : DEFAULT_SOFT_OPT_IN.maxMonths,
  };
}

export async function saveSoftOptIn(s: SoftOptIn): Promise<void> {
  const value = { enabled: s.enabled, maxMonths: s.maxMonths };
  await prisma.setting.upsert({
    where: { key: SOFT_KEY },
    create: { key: SOFT_KEY, value },
    update: { value },
  });
}

/** A contact with the address kept for the sender (S9.3); the admin screens never show it. */
export type MailContact = Contact & { email: string };

/**
 * Every address the shop knows, one row each: the newsletter sign-up, the account (not anonymised) and the
 * purchases and cart behind it, summed. Order statistics count sales only.
 */
export async function loadContacts(now = new Date()): Promise<MailContact[]> {
  const subs = await prisma.newsletterSubscriber.findMany({
    select: { email: true, status: true, locale: true },
  });
  const customers = await prisma.customer.findMany({
    select: { id: true, email: true, locale: true, anonymizedAt: true },
  });
  const nonSale = Prisma.join([...NON_SALE_STATUSES]);
  const orders = await prisma.$queryRaw<
    { email: string; count: number; total: number; first: Date; last: Date; locale: string }[]
  >`SELECT lower(email) AS email, COUNT(*)::int AS count,
           SUM(GREATEST(0, "totalBani" - "refundedBani"))::int AS total,
           MIN("createdAt") AS first, MAX("createdAt") AS last,
           (ARRAY_AGG(locale::text ORDER BY "createdAt" DESC))[1] AS locale
      FROM "Order" WHERE status::text NOT IN (${nonSale}) GROUP BY 1`;
  const cats = await prisma.$queryRaw<{ email: string; cats: string[] }[]>`
    SELECT lower(o.email) AS email, ARRAY_AGG(DISTINCT pc."categoryId") AS cats
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o.id
      JOIN "ProductCategory" pc ON pc."productId" = oi."productId"
     WHERE o.status::text NOT IN (${nonSale})
     GROUP BY 1`;
  const carts = await prisma.$queryRaw<{ id: string; at: Date }[]>`
    SELECT c."customerId" AS id, MAX(c."updatedAt") AS at
      FROM "Cart" c JOIN "CartItem" ci ON ci."cartId" = c.id
     WHERE c."customerId" IS NOT NULL AND c."updatedAt" >= ${new Date(now.getTime() - 8 * DAY)}
     GROUP BY 1`;

  const out = new Map<string, MailContact>();
  const get = (email: string, locale: string): MailContact => {
    const key = email.trim().toLowerCase();
    let c = out.get(key);
    if (!c) {
      c = {
        email: key,
        locale: locale === 'hu' || locale === 'en' ? locale : 'ro',
        subscriber: null,
        anonymized: false,
        orders: { count: 0, totalBani: 0, firstAt: null, lastAt: null, categoryIds: [] },
        abandonedCartAt: null,
      };
      out.set(key, c);
    }
    return c;
  };
  for (const s of subs) get(s.email, s.locale).subscriber = s.status;
  const byId = new Map<string, string>();
  for (const cu of customers) {
    const c = get(cu.email, cu.locale);
    if (cu.anonymizedAt) c.anonymized = true;
    byId.set(cu.id, c.email);
  }
  for (const o of orders) {
    const c = get(o.email, o.locale);
    c.orders = { ...c.orders, count: o.count, totalBani: o.total, firstAt: o.first, lastAt: o.last };
  }
  for (const x of cats) {
    const c = out.get(x.email);
    if (c) c.orders = { ...c.orders, categoryIds: x.cats };
  }
  for (const cart of carts) {
    const email = byId.get(cart.id);
    if (email) out.get(email)!.abandonedCartAt = cart.at;
  }
  return [...out.values()];
}

export async function consentContext(
  now = new Date(),
  similarProductsOnly = true,
): Promise<ConsentContext> {
  return { now, softOptIn: await getSoftOptIn(), similarProductsOnly };
}

export async function previewDefinition(
  def: SegmentDefinition,
  now = new Date(),
  contacts?: readonly Contact[],
): Promise<SegmentResult> {
  return buildSegment(contacts ?? (await loadContacts(now)), def, await consentContext(now));
}

export async function createSegment(
  name: string,
  definition: SegmentDefinition,
  adminId: string,
): Promise<string> {
  const row = await prisma.segment.create({
    data: { name, definition: definition as unknown as Prisma.InputJsonValue, createdBy: adminId },
  });
  return row.id;
}

export const deleteSegment = async (id: string): Promise<boolean> =>
  (await prisma.segment.deleteMany({ where: { id } })).count > 0;

/** Stores today's size of a segment (one per day; the latest wins). */
export async function snapshotSegment(
  id: string,
  now = new Date(),
  contacts?: readonly Contact[],
): Promise<SegmentResult | null> {
  const seg = await prisma.segment.findUnique({ where: { id } });
  if (!seg) return null;
  const result = await previewDefinition(parseDefinition(seg.definition), now, contacts);
  const date = new Date(`${now.toISOString().slice(0, 10)}T00:00:00Z`);
  const data = {
    size: result.eligible,
    matched: result.matched,
    excluded: result.excluded as unknown as Prisma.InputJsonValue,
  };
  await prisma.segmentSnapshot.upsert({
    where: { segmentId_date: { segmentId: id, date } },
    create: { segmentId: id, date, ...data },
    update: data,
  });
  return result;
}
