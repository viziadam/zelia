'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { requireAdmin } from '@/server/admin-guard';
import {
  createBlock,
  deleteBanner,
  deleteBlock,
  deleteTopbar,
  moveBanner,
  moveBlock,
  moveTopbar,
  saveBanner,
  saveBlock,
  saveTopbar,
  setBlockEnabled,
} from '@/server/admin/homepage';
import type { SettingsState } from '@/server/admin/settings-actions';
import { LOCALES3, emptyL3, type BlockFormInput, type L3Text } from '@/domain/home-block-form';
import type { BannerFormInput, TopbarFormInput } from '@/domain/banner-form';

const area = { area: 'marketing' } as const;
const PATH = '/admin/homepage';

// Form payloads arrive as JSON: every value is coerced to the expected primitive before validation.
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const l3 = (v: unknown): L3Text => {
  const o = rec(v);
  const out = emptyL3();
  for (const l of LOCALES3) out[l] = s(o[l]);
  return out;
};
function payload(fd: FormData): Record<string, unknown> | null {
  const raw = fd.get('payload');
  if (typeof raw !== 'string' || raw.length > 60_000) return null;
  try {
    return rec(JSON.parse(raw));
  } catch {
    return null;
  }
}

const toErrors = (errors: Record<string, string>) => errors;

export async function saveBlockAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const p = payload(fd);
  const id = s(fd.get('id'));
  if (!p || !id) return { ok: false, errors: {}, code: 'invalid' };
  const input: BlockFormInput = {
    enabled: p.enabled === true,
    startsAt: s(p.startsAt),
    endsAt: s(p.endsAt),
    l3: Object.fromEntries(Object.entries(rec(p.l3)).map(([k, v]) => [k, l3(v)])),
    config: Object.fromEntries(Object.entries(rec(p.config)).map(([k, v]) => [k, s(v)])),
    categories: Array.isArray(p.categories) ? p.categories.map(s).filter(Boolean) : [],
    items: Array.isArray(p.items)
      ? p.items.slice(0, 20).map((it) => ({
          icon: s(rec(it).icon),
          title: l3(rec(it).title),
          text: l3(rec(it).text),
        }))
      : [],
  };
  const r = await saveBlock(admin.id, id, input);
  revalidatePath(PATH);
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true } : { ok: false, errors: toErrors(r.errors), code: r.code };
}

export async function createBlockAction(type: string): Promise<void> {
  const admin = await requireAdmin(area);
  const id = await createBlock(admin.id, String(type));
  revalidatePath(PATH);
  if (id) redirect(`${PATH}/${id}`);
}

export async function moveBlockAction(id: string, dir: 'up' | 'down'): Promise<void> {
  const admin = await requireAdmin(area);
  await moveBlock(admin.id, String(id), dir === 'up' ? 'up' : 'down');
  revalidatePath(PATH);
  revalidatePath('/', 'layout');
}

export async function setBlockEnabledAction(id: string, enabled: boolean): Promise<boolean> {
  const admin = await requireAdmin(area);
  const ok = await setBlockEnabled(admin.id, String(id), enabled === true);
  revalidatePath(PATH);
  revalidatePath('/', 'layout');
  return ok;
}

export async function deleteBlockAction(id: string): Promise<boolean> {
  const admin = await requireAdmin(area);
  const ok = await deleteBlock(admin.id, String(id));
  revalidatePath(PATH);
  revalidatePath('/', 'layout');
  return ok;
}

export async function saveBannerAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const p = payload(fd);
  const blockId = s(fd.get('blockId'));
  if (!p || !blockId) return { ok: false, errors: {}, code: 'invalid' };
  const input: BannerFormInput = {
    linkTo: s(p.linkTo),
    enabled: p.enabled === true,
    startsAt: s(p.startsAt),
    endsAt: s(p.endsAt),
    eyebrow: l3(p.eyebrow),
    title: l3(p.title),
    text: l3(p.text),
    ctaLabel: l3(p.ctaLabel),
    imageAlt: l3(p.imageAlt),
  };
  const file = fd.get('image');
  const image =
    file instanceof File && file.size > 0
      ? { bytes: new Uint8Array(await file.arrayBuffer()) }
      : null;
  const id = s(fd.get('id')) || null;
  const r = await saveBanner(admin.id, id, blockId, input, image, fd.get('removeImage') === 'on');
  revalidatePath('/', 'layout');
  if (r.ok) {
    revalidatePath(`${PATH}/${blockId}`);
    redirect(`${PATH}/${blockId}?saved=1`);
  }
  return { ok: false, errors: toErrors(r.errors), code: r.code };
}

export async function moveBannerAction(id: string, dir: 'up' | 'down'): Promise<void> {
  const admin = await requireAdmin(area);
  await moveBanner(admin.id, String(id), dir === 'up' ? 'up' : 'down');
  revalidatePath(PATH, 'layout');
  revalidatePath('/', 'layout');
}

export async function deleteBannerAction(id: string): Promise<boolean> {
  const admin = await requireAdmin(area);
  const blockId = await deleteBanner(admin.id, String(id));
  revalidatePath(PATH, 'layout');
  revalidatePath('/', 'layout');
  return blockId !== null;
}

export async function saveTopbarAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const p = payload(fd);
  if (!p) return { ok: false, errors: {}, code: 'invalid' };
  const input: TopbarFormInput = {
    text: l3(p.text),
    enabled: p.enabled === true,
    startsAt: s(p.startsAt),
    endsAt: s(p.endsAt),
  };
  const r = await saveTopbar(admin.id, s(fd.get('id')) || null, input);
  revalidatePath(`${PATH}/topbar`);
  revalidatePath('/', 'layout');
  return r.ok ? { ok: true } : { ok: false, errors: toErrors(r.errors), code: r.code };
}

export async function moveTopbarAction(id: string, dir: 'up' | 'down'): Promise<void> {
  const admin = await requireAdmin(area);
  await moveTopbar(admin.id, String(id), dir === 'up' ? 'up' : 'down');
  revalidatePath(`${PATH}/topbar`);
  revalidatePath('/', 'layout');
}

export async function deleteTopbarAction(id: string): Promise<boolean> {
  const admin = await requireAdmin(area);
  const ok = await deleteTopbar(admin.id, String(id));
  revalidatePath(`${PATH}/topbar`);
  revalidatePath('/', 'layout');
  return ok;
}
