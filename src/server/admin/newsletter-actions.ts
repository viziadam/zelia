'use server';

import { revalidatePath } from 'next/cache';
import { validateNewsletterForm } from '@/domain/newsletter';
import { requireAdmin } from '@/server/admin-guard';
import { saveNewsletterSettings } from '@/server/admin/newsletter';
import type { SettingsState } from '@/server/admin/settings-actions';

export async function saveNewsletterSettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'marketing' });
  const raw = fd.get('abandonedCartHours');
  const v = validateNewsletterForm({ abandonedCartHours: typeof raw === 'string' ? raw : '' });
  if (!v.data) return { ok: false, errors: v.errors };
  await saveNewsletterSettings(admin.id, v.data);
  revalidatePath('/admin/newsletter');
  return { ok: true };
}
