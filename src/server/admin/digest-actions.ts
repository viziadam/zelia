'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { getDigestSettings, saveDigestSettings, sendDigest } from '@/server/growth/digest';

/** Switching the summary on or off is an owner decision (the settings area is owner-only). */
export async function saveDigestSettingsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const before = await getDigestSettings();
  const enabled = fd.get('enabled') === 'on';
  await saveDigestSettings({ enabled });
  await writeAudit({
    adminUserId: admin.id,
    action: 'growth.digest.settings',
    entityType: 'GrowthDigest',
    before,
    after: { enabled },
  });
  revalidatePath('/admin/growth/digest');
  return { ok: true };
}

/** A test send to the signed-in owner only. */
export async function sendDigestTestAction(): Promise<{ ok: boolean; reason?: string }> {
  const admin = await requireAdmin({ area: 'settings' });
  const r = await sendDigest({ to: [admin.email] });
  await writeAudit({
    adminUserId: admin.id,
    action: 'growth.digest.test',
    entityType: 'GrowthDigest',
    after: r.ok ? { ok: true, findings: r.findings } : { ok: false, reason: r.reason },
  });
  revalidatePath('/admin/growth/digest');
  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
}
