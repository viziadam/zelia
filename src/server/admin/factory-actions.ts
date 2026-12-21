'use server';

import { revalidatePath } from 'next/cache';
import { isVoiceLocale } from '@/domain/growth/brand-voice';
import { parseSkuList } from '@/domain/guides';
import type { GuideBody } from '@/domain/growth/content';
import { requireAdmin } from '@/server/admin-guard';
import type { SettingsState } from '@/server/admin/settings-actions';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import {
  approveDraft,
  bulkApprove,
  commentOn,
  createContent,
  draftFromIdea,
  generateDraft,
  liveContentDeps,
  moveDraft,
  rejectDraft,
  restoreVersion,
  saveBody,
  scheduleDraft,
  type GenerateResult,
} from '@/server/growth/content';

const str = (fd: FormData, k: string) =>
  typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '';
const fail = (code: string): SettingsState => ({ ok: false, errors: {}, code });
const PAGE = '/admin/growth/content';
const touch = (id?: string) => {
  revalidatePath(PAGE);
  if (id) revalidatePath(`${PAGE}/${id}`);
};

const generateState = (r: GenerateResult): SettingsState =>
  r.status === 'ok'
    ? { ok: true }
    : fail(
        {
          not_found: 'content_not_found',
          locked: 'content_locked',
          external: 'content_external',
          not_connected: 'content_ai_not_connected',
          budget: 'content_ai_budget',
          failed: 'content_ai_failed',
        }[r.status],
      );

/** The wizard: a guide topic → an item → the AI draft, synchronously ("generate now"). */
export async function createContentAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const locale = str(fd, 'locale');
  const title = str(fd, 'title').trim();
  if (!isVoiceLocale(locale)) return { ok: false, errors: { locale: 'invalid' } };
  if (!title) return { ok: false, errors: { title: 'required' } };
  if (title.length > 200) return { ok: false, errors: { title: 'too_long' } };
  const outline = str(fd, 'outline')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 8);
  const deps = await liveContentDeps();
  const row = await createContent(
    {
      channel: 'guide',
      locale,
      title,
      brief: outline.join('; ').slice(0, 1000),
      campaignId: null,
      entityRef: null,
      plannedOn: null,
    },
    deps,
  );
  const r = await generateDraft(
    { id: row.id, skus: parseSkuList(str(fd, 'skus')).slice(0, 6), outline },
    deps,
  );
  touch();
  return generateState(r);
}

export async function generateDraftAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await generateDraft({ id }, await liveContentDeps());
  touch(id);
  return generateState(r);
}

/** A guide idea found by the SEO analysis becomes a draft. */
export async function draftFromIdeaAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const rec = await prisma.recommendation.findUnique({ where: { id: str(fd, 'recId') } });
  if (!rec || rec.type !== 'guide_idea') return fail('content_not_found');
  const p = (rec.proposed ?? {}) as {
    title?: unknown;
    outline?: unknown;
    queries?: unknown;
    locale?: unknown;
  };
  const strs = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const locale = isVoiceLocale(p.locale) ? p.locale : 'ro';
  const r = await draftFromIdea(
    {
      recId: rec.id,
      title: typeof p.title === 'string' ? p.title : rec.title,
      outline: strs(p.outline),
      queries: strs(p.queries),
      locale,
    },
    await liveContentDeps(),
  );
  touch();
  return r.result.status === 'locked' ? { ok: true } : generateState(r.result);
}

export async function saveBodyAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const body: GuideBody = {
    title: str(fd, 'title'),
    excerpt: str(fd, 'excerpt'),
    body: str(fd, 'body'),
    seoTitle: str(fd, 'seoTitle'),
    seoDescription: str(fd, 'seoDescription'),
  };
  const r = await saveBody({ id, body, adminId: admin.id }, await liveContentDeps());
  touch(id);
  if (r.ok) return { ok: true };
  return fail(r.code === 'locked' ? 'content_locked' : `content_${r.code}`);
}

export async function restoreVersionAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await restoreVersion(
    { id, index: Number(str(fd, 'index')), adminId: admin.id },
    await liveContentDeps(),
  );
  touch(id);
  return r.ok ? { ok: true } : fail(r.code === 'locked' ? 'content_locked' : 'content_not_found');
}

export async function commentAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await commentOn(
    { id, adminId: admin.id, name: admin.name, text: str(fd, 'text') },
    await liveContentDeps(),
  );
  touch(id);
  if (r.ok) return { ok: true };
  if (r.code === 'required' || r.code === 'too_long')
    return { ok: false, errors: { text: r.code } };
  return fail('content_not_found');
}

/** Approving files an unpublished guide (low risk): editors may do it; it is audited. */
export async function approveDraftAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await approveDraft({ id, adminId: admin.id }, await liveContentDeps());
  touch(id);
  if (!r.ok) return fail(`content_${r.code}`);
  await writeAudit({
    adminUserId: admin.id,
    action: 'content.approve',
    entityType: 'ContentDraft',
    entityId: id,
    after: { guideId: r.guideId },
  });
  revalidatePath('/admin/guides');
  return { ok: true };
}

export async function bulkApproveAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'growth' });
  const ids = fd.getAll('ids').filter((v): v is string => typeof v === 'string');
  if (!ids.length) return fail('content_none_selected');
  const r = await bulkApprove({ ids, adminId: admin.id }, await liveContentDeps());
  touch();
  await writeAudit({
    adminUserId: admin.id,
    action: 'content.bulk_approve',
    entityType: 'ContentDraft',
    after: { approved: r.approved, skipped: r.skipped },
  });
  revalidatePath('/admin/guides');
  return r.approved
    ? { ok: true, message: `${r.approved}/${r.approved + r.skipped}` }
    : fail('content_bulk_none');
}

/** The publication day of a guide is the owner's decision. */
export async function scheduleDraftAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'settings' });
  const id = str(fd, 'id');
  const day = str(fd, 'day');
  const r = await scheduleDraft({ id, day }, await liveContentDeps());
  touch(id);
  if (!r.ok) {
    if (r.code === 'invalid' || r.code === 'past' || r.code === 'too_far')
      return { ok: false, errors: { day: r.code === 'invalid' ? 'invalid' : r.code } };
    return fail('content_locked');
  }
  await writeAudit({
    adminUserId: admin.id,
    action: 'content.schedule',
    entityType: 'ContentDraft',
    entityId: id,
    after: { day },
  });
  return { ok: true };
}

/** Drag and drop on the calendar. */
export async function moveDraftAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await moveDraft({ id, day: str(fd, 'day') }, await liveContentDeps());
  touch(id);
  if (r.ok) return { ok: true };
  return r.code === 'past' || r.code === 'too_far'
    ? { ok: false, errors: { day: r.code } }
    : fail(r.code === 'not_found' ? 'content_not_found' : 'content_locked');
}

export async function rejectDraftAction(fd: FormData): Promise<SettingsState> {
  await requireAdmin({ area: 'growth' });
  const id = str(fd, 'id');
  const r = await rejectDraft(id, await liveContentDeps());
  touch(id);
  return r.ok ? { ok: true } : fail('content_locked');
}
