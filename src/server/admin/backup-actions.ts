'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import { runBackup } from '@/server/backup';
import { writeAudit } from '@/server/audit';

export type BackupActionResult = { ok: true; name: string } | { ok: false; error: string };

/** Manual backup (SPEC 5.11): the same dump the worker makes every day. Owner only. */
export async function runBackupAction(): Promise<BackupActionResult> {
  const admin = await requireAdmin({ area: 'settings' });
  const r = await runBackup();
  await writeAudit({
    adminUserId: admin.id,
    action: 'backup.manual',
    entityType: 'Backup',
    after: r.ok ? { file: r.file.name, bytes: r.file.bytes } : { error: r.error.slice(0, 200) },
  });
  revalidatePath('/admin/settings/backup');
  return r.ok ? { ok: true, name: r.file.name } : { ok: false, error: r.error };
}
