import type { Prisma } from '@/generated/prisma/client';
import {
  CUSTOMER_PAGE_SIZE,
  customerSpend,
  parseTags,
  type CustomerFilters,
} from '@/domain/customer-admin';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { getBalance } from '@/server/loyalty';
import { anonymizeCustomer, exportCustomerData } from '@/server/account/customer';

export function customerWhere(f: CustomerFilters): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [{ anonymizedAt: null }];
  if (f.view === 'deletion') and.push({ deletionRequestedAt: { not: null } });
  if (f.newsletter) and.push({ newsletterOptIn: f.newsletter === 'subscribed' });
  if (f.tag) and.push({ tags: { has: f.tag } });
  if (f.q) {
    and.push({
      OR: [
        { email: { contains: f.q, mode: 'insensitive' } },
        { firstName: { contains: f.q, mode: 'insensitive' } },
        { lastName: { contains: f.q, mode: 'insensitive' } },
        { phone: { contains: f.q } },
      ],
    });
  }
  return { AND: and };
}

export async function listCustomers(f: CustomerFilters) {
  const where = customerWhere(f);
  const [rows, total, deletionRequests] = await Promise.all([
    prisma.customer.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (f.page - 1) * CUSTOMER_PAGE_SIZE,
      take: CUSTOMER_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        tags: true,
        newsletterOptIn: true,
        deletionRequestedAt: true,
        createdAt: true,
      },
    }),
    prisma.customer.count({ where }),
    prisma.customer.count({ where: { anonymizedAt: null, deletionRequestedAt: { not: null } } }),
  ]);
  const ids = rows.map((r) => r.id);
  const orders = await prisma.order.findMany({
    where: { customerId: { in: ids } },
    select: { customerId: true, status: true, totalBani: true, refundedBani: true },
  });
  const points = new Map(
    await Promise.all(ids.map(async (id) => [id, (await getBalance(id)).state.available] as const)),
  );
  return {
    total,
    deletionRequests,
    rows: rows.map((r) => ({
      ...r,
      spend: customerSpend(orders.filter((o) => o.customerId === r.id)),
      pointsAvailable: points.get(r.id) ?? 0,
    })),
  };
}

export async function getCustomerDetail(id: string) {
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      addresses: { orderBy: { isDefault: 'desc' } },
      orders: {
        orderBy: { placedAt: 'desc' },
        select: {
          id: true,
          number: true,
          status: true,
          totalBani: true,
          refundedBani: true,
          placedAt: true,
          _count: { select: { returns: true } },
        },
      },
      _count: { select: { reviews: true } },
    },
  });
  if (!customer) return null;
  const [balance, subscriber] = await Promise.all([
    getBalance(id),
    prisma.newsletterSubscriber.findUnique({
      where: { email: customer.email },
      select: { status: true },
    }),
  ]);
  return {
    customer,
    spend: customerSpend(customer.orders),
    points: balance.state,
    newsletterStatus: subscriber?.status ?? null,
  };
}
export type CustomerDetail = NonNullable<Awaited<ReturnType<typeof getCustomerDetail>>>;

export type CustomerFailure =
  'not_found' | 'tags_too_many' | 'tags_too_long' | 'already_anonymized';

export async function saveCustomerTags(
  adminId: string,
  id: string,
  raw: string,
): Promise<{ ok: true; tags: string[] } | { ok: false; code: CustomerFailure }> {
  const parsed = parseTags(raw);
  if (!parsed.ok)
    return { ok: false, code: parsed.code === 'too_many' ? 'tags_too_many' : 'tags_too_long' };
  const customer = await prisma.customer.findUnique({
    where: { id },
    select: { tags: true, anonymizedAt: true },
  });
  if (!customer) return { ok: false, code: 'not_found' };
  if (customer.anonymizedAt) return { ok: false, code: 'already_anonymized' };
  await prisma.customer.update({ where: { id }, data: { tags: parsed.tags } });
  await writeAudit({
    adminUserId: adminId,
    action: 'customer.tags',
    entityType: 'Customer',
    entityId: id,
    before: { tags: customer.tags },
    after: { tags: parsed.tags },
  });
  return { ok: true, tags: parsed.tags };
}

/** The customer's data as the GDPR export (the same file the customer can download); the access is audited. */
export async function exportCustomerForAdmin(adminId: string, id: string) {
  const exists = await prisma.customer.findUnique({
    where: { id },
    select: { anonymizedAt: true },
  });
  if (!exists || exists.anonymizedAt) return null;
  const data = await exportCustomerData(id);
  await writeAudit({
    adminUserId: adminId,
    action: 'customer.export',
    entityType: 'Customer',
    entityId: id,
  });
  return data;
}

/**
 * Erases the personal data of an account (GDPR). Orders stay for the accounting law but lose the
 * link to the account; the newsletter row and the name on reviews go too. The audit entry never
 * carries the e-mail address.
 */
export async function anonymizeCustomerForAdmin(
  adminId: string,
  id: string,
): Promise<{ ok: true } | { ok: false; code: CustomerFailure }> {
  const customer = await prisma.customer.findUnique({
    where: { id },
    select: { email: true, anonymizedAt: true },
  });
  if (!customer) return { ok: false, code: 'not_found' };
  if (customer.anonymizedAt) return { ok: false, code: 'already_anonymized' };
  await prisma.review.updateMany({ where: { customerId: id }, data: { authorName: 'Anonim' } });
  await prisma.newsletterSubscriber.deleteMany({ where: { email: customer.email } });
  await anonymizeCustomer(id);
  await writeAudit({
    adminUserId: adminId,
    action: 'customer.anonymize',
    entityType: 'Customer',
    entityId: id,
  });
  return { ok: true };
}
