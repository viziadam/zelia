'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import { dismissNotFound, redirectNotFound } from '@/server/admin/seo-404';
import type { SettingsState } from '@/server/admin/settings-actions';

const area = { area: 'growth' } as const;

/** One-click 301 from a logged 404 (S5.3); the redirect manager's own validation applies. */
export async function redirectNotFoundAction(id: string, to: string): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const r = await redirectNotFound(admin.id, String(id), String(to));
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/seo/404');
  return { ok: true };
}

export async function dismissNotFoundAction(id: string): Promise<{ ok: boolean }> {
  const admin = await requireAdmin(area);
  const ok = await dismissNotFound(admin.id, String(id));
  revalidatePath('/admin/seo/404');
  return { ok };
}
