import {
  summarizeCod,
  type CodSettlement,
  type CodStatusFilter,
} from '@/domain/cod-reconciliation';
import { prisma } from '@/server/db';
import { writeAudit } from '@/server/audit';
import type { Range } from '@/server/admin/reports';

/** Orders whose cash the courier has collected: delivered, and not (yet) refunded or returned. */
const DELIVERED = ['DELIVERED', 'CLOSED'] as const;

export type CodRow = {
  id: string;
  number: number;
  deliveredAt: Date | null;
  name: string;
  trackingNumber: string | null;
  totalBani: number;
  settlement: CodSettlement;
  receivedAt: Date | null;
};

/**
 * Delivered cash-on-delivery orders (by delivery date in the range). The summary always covers the
 * whole range; `rows` follows the status filter.
 */
export async function getCodReport(range: Range, filter: CodStatusFilter) {
  const orders = await prisma.order.findMany({
    where: {
      paymentMethod: 'COD',
      status: { in: [...DELIVERED] },
      deliveredAt: { gte: range.from, lt: range.to },
    },
    orderBy: [{ deliveredAt: 'asc' }, { number: 'asc' }],
    select: {
      id: true,
      number: true,
      deliveredAt: true,
      shipFirstName: true,
      shipLastName: true,
      trackingNumber: true,
      totalBani: true,
      codSettlement: true,
      codReceivedAt: true,
    },
  });
  const all: CodRow[] = orders.map((o) => ({
    id: o.id,
    number: o.number,
    deliveredAt: o.deliveredAt,
    name: `${o.shipFirstName} ${o.shipLastName}`,
    trackingNumber: o.trackingNumber,
    totalBani: o.totalBani,
    settlement: o.codSettlement,
    receivedAt: o.codReceivedAt,
  }));
  const rows = all.filter((r) =>
    filter === 'all'
      ? true
      : filter === 'received'
        ? r.settlement === 'RECEIVED'
        : r.settlement === 'WITH_SUPPLIER',
  );
  return { rows, summary: summarizeCod(all) };
}

/**
 * Marks delivered COD orders as received from the supplier, or back as still with the supplier.
 * Other orders (card, not delivered) are ignored. Returns how many orders changed.
 */
export async function setCodSettlement(
  adminId: string,
  orderIds: readonly string[],
  to: CodSettlement,
  now = new Date(),
): Promise<number> {
  const ids = [...new Set(orderIds)].slice(0, 500);
  if (ids.length === 0) return 0;
  const changed = await prisma.order.findMany({
    where: {
      id: { in: ids },
      paymentMethod: 'COD',
      status: { in: [...DELIVERED] },
      codSettlement: { not: to },
    },
    select: { id: true, number: true, totalBani: true },
  });
  if (changed.length === 0) return 0;
  await prisma.order.updateMany({
    where: { id: { in: changed.map((o) => o.id) } },
    data: { codSettlement: to, codReceivedAt: to === 'RECEIVED' ? now : null },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'cod.settlement',
    entityType: 'Order',
    entityId: changed.length === 1 ? changed[0]!.id : undefined,
    after: {
      to,
      orders: changed.map((o) => o.number),
      totalBani: changed.reduce((s, o) => s + o.totalBani, 0),
    },
  });
  return changed.length;
}
