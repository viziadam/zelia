'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import {
  saveAiSettingsFromAdmin,
  saveAnthropicKeyFromAdmin,
  testAnthropic,
  type TestAiResult,
} from '@/server/admin/ai';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';

/** Budget, models and prices are the owner's decision (the settings area). */
export async function saveAiSettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const form: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === 'string') form[k] = v;
  const r = await saveAiSettingsFromAdmin(admin.id, form);
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/growth/ai');
  return { ok: true };
}

/** The API key is write-only: an empty field keeps the stored one, the checkbox removes it. */
export async function saveAnthropicKeyAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await saveAnthropicKeyFromAdmin(admin.id, {
    apiKey: str(fd, 'apiKey'),
    clear: fd.get('clear') === 'on',
  });
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  revalidatePath('/admin/growth/ai');
  return { ok: true };
}

export async function testAnthropicAction(): Promise<TestAiResult> {
  await requireAdmin({ area: 'integrations' });
  const r = await testAnthropic();
  revalidatePath('/admin/integrations');
  revalidatePath('/admin/growth/ai');
  return r;
}
