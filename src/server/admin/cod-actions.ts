'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import { setCodSettlement } from '@/server/admin/cod';

/** Form fields: `id` (one or more order ids) and `to` (`RECEIVED` | `WITH_SUPPLIER`). Owner only. */
export async function setCodSettlementAction(fd: FormData): Promise<{ changed: number }> {
  const admin = await requireAdmin({ area: 'reports' });
  const to = fd.get('to') === 'RECEIVED' ? 'RECEIVED' : 'WITH_SUPPLIER';
  const ids = fd.getAll('id').filter((v): v is string => typeof v === 'string');
  const changed = await setCodSettlement(admin.id, ids, to);
  revalidatePath('/admin/reports');
  return { changed };
}
