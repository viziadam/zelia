'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import { createRedirect, deleteRedirect } from '@/server/admin/redirects';
import type { SettingsState } from '@/server/admin/settings-actions';

const area = { area: 'content' } as const;

export async function createRedirectAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const str = (k: string) => (typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '');
  const r = await createRedirect(admin.id, {
    from: str('from'),
    to: str('to'),
    status: Number(str('status')),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/redirects');
  return { ok: true };
}

export async function deleteRedirectAction(id: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin(area);
  const ok = await deleteRedirect(admin.id, String(id));
  revalidatePath('/admin/redirects');
  return { ok };
}
