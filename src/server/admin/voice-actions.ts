'use server';

import { revalidatePath } from 'next/cache';
import { isVoiceLocale, parseGlossaryForm, parseVoiceForm } from '@/domain/growth/brand-voice';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { getBrandVoice, getGlossary, saveBrandVoice, saveGlossary } from '@/server/ai/brand-voice';
import { writeAudit } from '@/server/audit';

function entries(fd: FormData): Record<string, string> {
  const f: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === 'string') f[k] = v;
  return f;
}

/** The brand voice shapes every AI text, so it is the owner's (settings area). */
export async function saveBrandVoiceAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const f = entries(fd);
  if (!isVoiceLocale(f.locale)) return { ok: false, errors: { locale: 'invalid' } };
  const parsed = parseVoiceForm(f.locale, f);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const before = await getBrandVoice(f.locale);
  await saveBrandVoice(parsed.value);
  await writeAudit({
    adminUserId: admin.id,
    action: 'ai.brand_voice',
    entityType: 'BrandVoice',
    entityId: f.locale,
    before: { tone: before.tone, bannedPhrases: before.bannedPhrases },
    after: { tone: parsed.value.tone, bannedPhrases: parsed.value.bannedPhrases },
  });
  revalidatePath('/admin/growth/ai/voice');
  return { ok: true };
}

export async function saveGlossaryAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const parsed = parseGlossaryForm(entries(fd));
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  const before = await getGlossary();
  await saveGlossary(parsed.rows);
  await writeAudit({
    adminUserId: admin.id,
    action: 'ai.glossary',
    entityType: 'Setting',
    before: { rows: before.length },
    after: { rows: parsed.rows.length },
  });
  revalidatePath('/admin/growth/ai/voice');
  return { ok: true };
}
