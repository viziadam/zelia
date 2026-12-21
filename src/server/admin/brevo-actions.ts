'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { saveBrevoFromAdmin, testBrevo, type TestBrevoResult } from '@/server/admin/brevo';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

/** The API key is write-only: an empty field keeps the stored one, the checkbox removes it. */
export async function saveBrevoAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveBrevoFromAdmin(admin.id, {
    apiKey: str(fd, 'apiKey'),
    clear: fd.get('clear') === 'on',
    dailyLimit: str(fd, 'dailyLimit'),
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

export async function testBrevoAction(): Promise<TestBrevoResult> {
  await requireAdmin({ area: 'integrations' });
  const r = await testBrevo();
  revalidatePath('/admin/integrations');
  return r;
}
