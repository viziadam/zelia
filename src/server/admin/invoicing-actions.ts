'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { saveInvoicingConnection, testInvoicingConnection } from '@/server/admin/invoicing';
import { cancelInvoice, issueInvoice, sendInvoiceEmail } from '@/server/invoicing/issue';

export async function saveInvoicingAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const str = (k: string) => (typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '');
  const r = await saveInvoicingConnection(admin.id, {
    adapterId: str('adapterId'),
    blockId: str('blockId'),
    prefix: str('prefix'),
    apiKey: str('apiKey'),
    clearKey: fd.get('clearKey') === 'on',
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

export async function testInvoicingAction(): Promise<{ ok: boolean; detail: string }> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await testInvoicingConnection(admin.id);
  revalidatePath('/admin/integrations');
  return r;
}

export type InvoiceActionResult = { ok: true; emailed?: boolean } | { ok: false; code: string };

/** The invoice buttons of the order page: the orders area applies (integrations are owner-only). */
export async function issueInvoiceAction(orderId: string): Promise<InvoiceActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const r = await issueInvoice(orderId, { adminId: admin.id });
  revalidatePath(`/admin/orders/${orderId}`);
  return r.ok ? { ok: true, emailed: r.emailed } : { ok: false, code: r.code };
}

export async function cancelInvoiceAction(orderId: string): Promise<InvoiceActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  const r = await cancelInvoice(orderId, { adminId: admin.id });
  revalidatePath(`/admin/orders/${orderId}`);
  return r.ok ? { ok: true } : { ok: false, code: r.code };
}

export async function resendInvoiceEmailAction(orderId: string): Promise<InvoiceActionResult> {
  await requireAdmin({ area: 'orders' });
  const r = await sendInvoiceEmail(orderId);
  revalidatePath(`/admin/orders/${orderId}`);
  return r === 'sent' ? { ok: true, emailed: true } : { ok: false, code: `email_${r}` };
}
