'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import { saveVolumeTiers } from '@/server/admin/volume-discounts';
import type { SettingsState } from '@/server/admin/settings-actions';
import type { TierFormRow } from '@/domain/volume-discount';

function parseRows(raw: unknown): TierFormRow[] | null {
  if (typeof raw !== 'string' || raw.length > 5000) return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return null;
    return data.map((r) => {
      const o = (r ?? {}) as Record<string, unknown>;
      return {
        minCart: typeof o.minCart === 'string' ? o.minCart : '',
        percent: typeof o.percent === 'string' ? o.percent : '',
        enabled: o.enabled === true,
      };
    });
  } catch {
    return null;
  }
}

export async function saveVolumeTiersAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'marketing' });
  const rows = parseRows(fd.get('rows'));
  if (!rows) return { ok: false, errors: {}, code: 'invalid' };
  const r = await saveVolumeTiers(admin.id, rows);
  if (!r.ok) {
    const errors: Record<string, string> = {};
    r.rowErrors.forEach((e, i) => {
      if (e.minCart) errors[`minCart.${i}`] = e.minCart;
      if (e.percent) errors[`percent.${i}`] = e.percent;
    });
    return {
      ok: false,
      errors,
      code:
        r.code === 'duplicate'
          ? 'tiers_duplicate'
          : r.code === 'too_many'
            ? 'tiers_too_many'
            : undefined,
    };
  }
  revalidatePath('/admin/volume-discounts');
  return { ok: true };
}
