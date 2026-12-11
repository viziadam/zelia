import type { ReactNode } from 'react';
import { visibleNav } from '@/admin/nav';
import { AdminShell } from '@/components/admin/admin-shell';
import { canAccess } from '@/domain/admin-permissions';
import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getBrandName } from '@/lib/shop-settings';

export const dynamic = 'force-dynamic';

export default async function PanelLayout({ children }: { children: ReactNode }) {
  const me = await requireAdmin();
  const groups = visibleNav((area) => canAccess(me.role, area));
  const ordersBadge = await prisma.order.count({ where: { status: { in: ['NEW', 'CONFIRMED'] } } });
  return (
    <AdminShell
      brand={getBrandName()}
      groups={groups}
      ordersBadge={ordersBadge}
      user={{ name: me.name, email: me.email, role: me.role }}
    >
      {children}
    </AdminShell>
  );
}
