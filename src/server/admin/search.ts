import { canAccess, type AdminRole } from '@/domain/admin-permissions';
import { prisma } from '@/server/db';

export const SEARCH_LIMIT = 8;

export type SearchResults = {
  q: string;
  orders: {
    id: string;
    number: number;
    status: string;
    name: string;
    email: string;
    totalBani: number;
  }[];
  products: { id: string; sku: string; name: string; status: string }[];
  customers: { id: string; email: string; name: string; orders: number }[];
};

/**
 * Global admin search (SPEC 5): orders, products and customers. Only the areas the admin's role may
 * open are searched, so an operator never sees what the role would not show on its own pages.
 */
export async function searchAdmin(role: AdminRole, raw: string): Promise<SearchResults> {
  const q = raw.trim().slice(0, 100);
  const out: SearchResults = { q, orders: [], products: [], customers: [] };
  if (q.length < 2) return out;
  const contains = { contains: q, mode: 'insensitive' as const };
  const digits = /^#?(\d{1,9})$/.exec(q);

  const [orders, products, customers] = await Promise.all([
    canAccess(role, 'orders')
      ? prisma.order.findMany({
          where: {
            OR: [
              { email: contains },
              { shipLastName: contains },
              { shipFirstName: contains },
              { phone: { contains: q.replace(/\s+/g, '') } },
              { publicId: q },
              { trackingNumber: { equals: q, mode: 'insensitive' } },
              ...(digits ? [{ number: Number(digits[1]) }] : []),
            ],
          },
          orderBy: { placedAt: 'desc' },
          take: SEARCH_LIMIT,
        })
      : [],
    canAccess(role, 'products')
      ? prisma.product.findMany({
          where: {
            OR: [
              { sku: contains },
              { brand: contains },
              { translations: { some: { name: contains } } },
            ],
          },
          orderBy: { updatedAt: 'desc' },
          take: SEARCH_LIMIT,
          include: { translations: { where: { locale: 'ro' }, select: { name: true } } },
        })
      : [],
    canAccess(role, 'customers')
      ? prisma.customer.findMany({
          where: {
            anonymizedAt: null,
            OR: [{ email: contains }, { firstName: contains }, { lastName: contains }],
          },
          orderBy: { createdAt: 'desc' },
          take: SEARCH_LIMIT,
          include: { _count: { select: { orders: true } } },
        })
      : [],
  ]);

  out.orders = orders.map((o) => ({
    id: o.id,
    number: o.number,
    status: o.status,
    name: `${o.shipFirstName} ${o.shipLastName}`,
    email: o.email,
    totalBani: o.totalBani,
  }));
  out.products = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.translations[0]?.name ?? p.sku,
    status: p.status,
  }));
  out.customers = customers.map((c) => ({
    id: c.id,
    email: c.email,
    name: [c.firstName, c.lastName].filter(Boolean).join(' '),
    orders: c._count.orders,
  }));
  return out;
}
