'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import {
  anonymizeCustomerForAdmin,
  saveCustomerTags,
  type CustomerFailure,
} from '@/server/admin/customers';

export type CustomerActionResult = { ok: true } | { ok: false; code: CustomerFailure };

export async function saveTagsAction(
  id: string,
  formData: FormData,
): Promise<CustomerActionResult> {
  const admin = await requireAdmin({ area: 'customers' });
  const raw = formData.get('tags');
  const r = await saveCustomerTags(admin.id, id, typeof raw === 'string' ? raw : '');
  if (!r.ok) return r;
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath('/admin/customers');
  return { ok: true };
}

export async function anonymizeAction(id: string): Promise<CustomerActionResult> {
  const admin = await requireAdmin({ area: 'customers' });
  const r = await anonymizeCustomerForAdmin(admin.id, id);
  if (!r.ok) return r;
  revalidatePath(`/admin/customers/${id}`);
  revalidatePath('/admin/customers');
  return { ok: true };
}
