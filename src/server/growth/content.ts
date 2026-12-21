/**
 * The content factory (S9.6): one list of planned and drafted content. Guides are written here (AI draft → edit →
 * approval → dated publication); mail, posts and ads keep their own editors and appear as planned items. Every draft
 * records whether AI wrote it and who approved it. Dependencies are injected so the chain runs in unit tests.
 */
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import {
  EMPTY_GUIDE_BODY,
  addComment,
  bulkApprovable,
  canMoveContent,
  canReschedule,
  checkPublishDay,
  guideBodyErrors,
  guideFormOf,
  isContentEditable,
  isDay,
  isDue,
  isWrittenHere,
  parseComments,
  parseGuideBody,
  parseVersions,
  pushVersion,
  type ContentChannel,
  type ContentComment,
  type ContentStatus,
  type ContentVersion,
  type GuideBody,
} from '@/domain/growth/content';
import type { PriceFacts } from '@/domain/growth/quality-checks';
import { validateGuideForm } from '@/domain/guides';
import { loadPromptContext, makeTask, type PromptContext } from '@/server/ai/prompt';
import { guideDraftV1 } from '@/server/ai/prompts/guide-draft.v1';
import { runQualityGate } from '@/server/ai/quality-gate';
import { liveDeps, runAi, type AiDeps } from '@/server/ai/runner';
import { prisma } from '@/server/db';
import { getStoreInfo } from '@/server/store-settings';

export type ContentRow = {
  id: string;
  planId: string | null;
  campaignId: string | null;
  channel: ContentChannel;
  locale: VoiceLocale;
  title: string;
  brief: string;
  plannedOn: string | null;
  status: ContentStatus;
  body: GuideBody;
  issues: string[];
  versions: ContentVersion[];
  comments: ContentComment[];
  aiGenerated: boolean;
  aiJobId: string | null;
  entityRef: string | null;
  approvedBy: string | null;
  approvedAt: Date | null;
  publishedAt: Date | null;
};

export type NewContent = Pick<
  ContentRow,
  'channel' | 'locale' | 'title' | 'brief' | 'campaignId' | 'entityRef' | 'plannedOn'
> &
  Partial<Pick<ContentRow, 'planId'>>;
export type ContentPatch = Partial<Omit<ContentRow, 'id' | 'channel'>>;

export interface ContentStore {
  create(c: NewContent): Promise<ContentRow>;
  get(id: string): Promise<ContentRow | null>;
  update(id: string, patch: ContentPatch): Promise<void>;
  /** Scheduled items whose day is `today` or earlier. */
  due(today: string): Promise<ContentRow[]>;
  byEntityRef(ref: string): Promise<ContentRow | null>;
}

export type GuideProduct = { name: string; description: string };

export type ContentDeps = {
  now(): Date;
  store: ContentStore;
  /** Products by SKU for the facts of a guide (unknown SKUs are left out). */
  products(skus: string[], locale: VoiceLocale): Promise<GuideProduct[]>;
  /** Files an approved guide in the Guides module, unpublished. */
  createGuide(
    body: GuideBody,
    locale: VoiceLocale,
    adminId: string,
  ): Promise<{ ok: true; id: string } | { ok: false; errors: Record<string, string> }>;
  publishGuide(guideId: string): Promise<boolean>;
  siteHost(): Promise<string>;
  ai: AiDeps;
  promptContext(locale: VoiceLocale): Promise<PromptContext>;
};

const todayOf = (d: Date) => d.toISOString().slice(0, 10);
const noPrices: PriceFacts = { amounts: { RON: [], HUF: [] }, percents: [] };

// ---- creating and generating ------------------------------------------------------------------------------------

export async function createContent(
  c: NewContent,
  deps: Pick<ContentDeps, 'store'>,
): Promise<ContentRow> {
  return deps.store.create(c);
}

export type GenerateResult =
  | { status: 'ok'; issues: string[] }
  | {
      status: 'not_found' | 'locked' | 'external' | 'not_connected' | 'budget' | 'failed';
    };

/** "Generate now": the AI writes the guide draft synchronously from the item's topic, outline and products. */
export async function generateDraft(
  a: { id: string; skus?: string[]; outline?: string[]; queries?: string[] },
  deps: ContentDeps,
): Promise<GenerateResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { status: 'not_found' };
  if (!isWrittenHere(row.channel)) return { status: 'external' };
  if (!isContentEditable(row.status)) return { status: 'locked' };
  const products = await deps.products(a.skus ?? [], row.locale);
  const ctx = await deps.promptContext(row.locale);
  const out = await runAi(
    makeTask(guideDraftV1, ctx),
    {
      locale: row.locale,
      topic: row.title,
      outline: (a.outline ?? []).slice(0, 8),
      queries: (a.queries ?? []).slice(0, 8),
      products: products.slice(0, 6),
    },
    { now: true, deps: deps.ai },
  );
  if (out.status === 'skipped')
    return { status: out.reason === 'not_connected' ? 'not_connected' : 'budget' };
  if (out.status !== 'done') return { status: 'failed' };
  const body = out.output as GuideBody;
  const issues = await checkBody(body, row.locale, products, deps);
  const version: ContentVersion = { at: deps.now().toISOString(), by: 'ai', kind: 'ai', body };
  await deps.store.update(a.id, {
    status: 'draft',
    body,
    title: body.title,
    issues,
    versions: pushVersion(row.versions, version),
    aiGenerated: true,
    aiJobId: out.jobId,
  });
  return { status: 'ok', issues };
}

/** The field limits plus the quality gate (invented facts, prices, claims, voice): the open problems of a body. */
async function checkBody(
  body: GuideBody,
  locale: VoiceLocale,
  products: GuideProduct[],
  deps: ContentDeps,
): Promise<string[]> {
  const issues = Object.entries(guideBodyErrors(body, locale)).map(([k, v]) => `${k}:${v}`);
  if (!body.body.trim()) return issues;
  const host = await deps.siteHost();
  const ctx = await deps.promptContext(locale);
  const gate = await runQualityGate(
    { channel: 'guide', field: 'body', locale, text: body.body.replace(/<[^>]+>/g, ' ') },
    {
      facts: {
        prices: noPrices,
        product: { text: products.map((p) => `${p.name}\n${p.description}`).join('\n') },
        links: { ownHosts: host ? [host] : [], requireUtm: false },
      },
      deps: deps.ai,
      voice: ctx.voice,
      glossary: ctx.glossary,
    },
  );
  return [...issues, ...gate.reasons];
}

/** An SEO guide idea (a `guide_idea` recommendation) becomes a guide draft, once: asking again opens the same item. */
export async function draftFromIdea(
  a: { recId: string; title: string; outline: string[]; queries: string[]; locale: VoiceLocale },
  deps: ContentDeps,
): Promise<{ id: string; result: GenerateResult }> {
  const ref = `rec:${a.recId}`;
  const existing = await deps.store.byEntityRef(ref);
  if (existing) return { id: existing.id, result: { status: 'locked' } };
  const row = await createContent(
    {
      channel: 'guide',
      locale: a.locale,
      title: a.title.slice(0, 200),
      brief: a.outline.join('; ').slice(0, 1000),
      campaignId: null,
      entityRef: ref,
      plannedOn: null,
    },
    deps,
  );
  return {
    id: row.id,
    result: await generateDraft({ id: row.id, outline: a.outline, queries: a.queries }, deps),
  };
}

// ---- editing ---------------------------------------------------------------------------------------------------

export type SaveResult =
  { ok: true; issues: string[] } | { ok: false; code: 'not_found' | 'locked' | 'external' };

/** The editor's save: a new version, the problems recomputed. */
export async function saveBody(
  a: { id: string; body: GuideBody; adminId: string },
  deps: ContentDeps,
): Promise<SaveResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (!isWrittenHere(row.channel)) return { ok: false, code: 'external' };
  if (!isContentEditable(row.status)) return { ok: false, code: 'locked' };
  const body = {
    title: a.body.title.trim(),
    excerpt: a.body.excerpt.trim(),
    body: a.body.body.trim(),
    seoTitle: a.body.seoTitle.trim(),
    seoDescription: a.body.seoDescription.trim(),
  };
  const issues = await checkBody(body, row.locale, [], deps);
  await deps.store.update(a.id, {
    status: 'draft',
    body,
    title: body.title || row.title,
    issues,
    versions: pushVersion(row.versions, {
      at: deps.now().toISOString(),
      by: a.adminId,
      kind: 'edit',
      body,
    }),
  });
  return { ok: true, issues };
}

export async function restoreVersion(
  a: { id: string; index: number; adminId: string },
  deps: ContentDeps,
): Promise<SaveResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  const v = row.versions[a.index];
  if (!v) return { ok: false, code: 'not_found' };
  if (!isContentEditable(row.status)) return { ok: false, code: 'locked' };
  const issues = await checkBody(v.body, row.locale, [], deps);
  await deps.store.update(a.id, {
    status: 'draft',
    body: v.body,
    title: v.body.title || row.title,
    issues,
    versions: pushVersion(row.versions, {
      at: deps.now().toISOString(),
      by: a.adminId,
      kind: 'restore',
      body: v.body,
    }),
  });
  return { ok: true, issues };
}

export async function commentOn(
  a: { id: string; adminId: string; name: string; text: string },
  deps: Pick<ContentDeps, 'store' | 'now'>,
): Promise<{ ok: true } | { ok: false; code: 'not_found' | 'required' | 'too_long' }> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  const r = addComment(row.comments, {
    at: deps.now().toISOString(),
    by: a.adminId,
    name: a.name,
    text: a.text,
  });
  if (!r.ok) return { ok: false, code: r.error };
  await deps.store.update(a.id, { comments: r.comments });
  return { ok: true };
}

// ---- approval and publication -----------------------------------------------------------------------------------

export type ApproveResult =
  | { ok: true; guideId: string }
  | {
      ok: false;
      code: 'not_found' | 'locked' | 'external' | 'issues' | 'guide';
      errors?: Record<string, string>;
    };

/**
 * Approving files the guide in the Guides module, unpublished (so this is low risk); it goes live only through the
 * separate, dated `scheduleDraft`. The approver is recorded on the draft.
 */
export async function approveDraft(
  a: { id: string; adminId: string },
  deps: ContentDeps,
): Promise<ApproveResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (!isWrittenHere(row.channel)) return { ok: false, code: 'external' };
  if (!canMoveContent(row.status, 'approved')) return { ok: false, code: 'locked' };
  if (row.issues.length) return { ok: false, code: 'issues' };
  // the status moves first: a second click cannot file the guide twice
  await deps.store.update(a.id, {
    status: 'approved',
    approvedBy: a.adminId,
    approvedAt: deps.now(),
  });
  const g = await deps.createGuide(row.body, row.locale, a.adminId);
  if (!g.ok) {
    await deps.store.update(a.id, { status: 'draft', approvedBy: null, approvedAt: null });
    return { ok: false, code: 'guide', errors: g.errors };
  }
  await deps.store.update(a.id, { entityRef: `guide:${g.id}` });
  return { ok: true, guideId: g.id };
}

export type BulkResult = { approved: number; skipped: number };

/** Bulk approval: only clean drafts of low-risk channels; the rest are skipped, never approved by accident. */
export async function bulkApprove(
  a: { ids: string[]; adminId: string },
  deps: ContentDeps,
): Promise<BulkResult> {
  let approved = 0;
  let skipped = 0;
  for (const id of [...new Set(a.ids)]) {
    const row = await deps.store.get(id);
    if (!row || !bulkApprovable(row)) {
      skipped += 1;
      continue;
    }
    const r = await approveDraft({ id, adminId: a.adminId }, deps);
    if (r.ok) approved += 1;
    else skipped += 1;
  }
  return { approved, skipped };
}

export type ScheduleResult =
  { ok: true } | { ok: false; code: 'not_found' | 'locked' | 'invalid' | 'past' | 'too_far' };

/** The owner picks the publication day of an approved guide; the worker publishes it on that day. */
export async function scheduleDraft(
  a: { id: string; day: string },
  deps: Pick<ContentDeps, 'store' | 'now'>,
): Promise<ScheduleResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (!canMoveContent(row.status, 'scheduled')) return { ok: false, code: 'locked' };
  const ok = checkPublishDay(a.day, todayOf(deps.now()));
  if (ok !== 'ok') return { ok: false, code: ok };
  await deps.store.update(a.id, { status: 'scheduled', plannedOn: a.day });
  return { ok: true };
}

/** Drag and drop on the calendar: a new planned day (a scheduled guide may not be moved into the past). */
export async function moveDraft(
  a: { id: string; day: string },
  deps: Pick<ContentDeps, 'store' | 'now'>,
): Promise<ScheduleResult> {
  const row = await deps.store.get(a.id);
  if (!row) return { ok: false, code: 'not_found' };
  if (!canReschedule(row.status)) return { ok: false, code: 'locked' };
  if (!isDay(a.day)) return { ok: false, code: 'invalid' };
  // a scheduled guide is a promise to go live: never into the past; ideas and drafts may sit on any day
  if (row.status === 'scheduled') {
    const check = checkPublishDay(a.day, todayOf(deps.now()));
    if (check !== 'ok') return { ok: false, code: check };
  }
  await deps.store.update(a.id, { plannedOn: a.day });
  return { ok: true };
}

export async function rejectDraft(
  id: string,
  deps: Pick<ContentDeps, 'store'>,
): Promise<{ ok: boolean }> {
  const row = await deps.store.get(id);
  if (!row || !canMoveContent(row.status, 'rejected')) return { ok: false };
  await deps.store.update(id, { status: 'rejected' });
  return { ok: true };
}

/** The worker: guides whose day has come go live. */
export async function publishDue(deps: ContentDeps): Promise<{ published: number }> {
  const today = todayOf(deps.now());
  let published = 0;
  for (const row of await deps.store.due(today)) {
    if (!isDue({ status: row.status, plannedOn: row.plannedOn }, today)) continue;
    const guideId = row.entityRef?.startsWith('guide:') ? row.entityRef.slice(6) : null;
    if (!guideId || !(await deps.publishGuide(guideId))) continue;
    await deps.store.update(row.id, { status: 'published', publishedAt: deps.now() });
    published += 1;
  }
  return { published };
}

// ---- live wiring ---------------------------------------------------------------------------------------------------

const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

type DbRow = Awaited<ReturnType<typeof prisma.contentDraft.findFirstOrThrow>>;
const rowOf = (r: DbRow): ContentRow => ({
  id: r.id,
  planId: r.planId,
  campaignId: r.campaignId,
  channel: r.channel as ContentChannel,
  locale: r.locale,
  title: r.title,
  brief: r.brief,
  plannedOn: dayOf(r.plannedOn),
  status: r.status as ContentStatus,
  body: r.channel === 'guide' ? parseGuideBody(r.body) : EMPTY_GUIDE_BODY,
  issues: Array.isArray(r.issues) ? (r.issues as string[]) : [],
  versions: parseVersions(r.versions),
  comments: parseComments(r.comments),
  aiGenerated: r.aiGenerated,
  aiJobId: r.aiJobId,
  entityRef: r.entityRef,
  approvedBy: r.approvedBy,
  approvedAt: r.approvedAt,
  publishedAt: r.publishedAt,
});

export const prismaContentStore: ContentStore = {
  async create(c) {
    return rowOf(
      await prisma.contentDraft.create({
        data: {
          channel: c.channel,
          locale: c.locale,
          title: c.title,
          brief: c.brief,
          campaignId: c.campaignId,
          entityRef: c.entityRef,
          plannedOn: toDate(c.plannedOn),
          planId: c.planId ?? null,
          status: 'idea',
        },
      }),
    );
  },
  async get(id) {
    const r = await prisma.contentDraft.findUnique({ where: { id } });
    return r ? rowOf(r) : null;
  },
  async update(id, p) {
    await prisma.contentDraft.update({
      where: { id },
      data: {
        ...(p.status !== undefined ? { status: p.status } : {}),
        ...(p.title !== undefined ? { title: p.title } : {}),
        ...(p.body !== undefined ? { body: p.body as never } : {}),
        ...(p.issues !== undefined ? { issues: p.issues } : {}),
        ...(p.versions !== undefined ? { versions: p.versions as never } : {}),
        ...(p.comments !== undefined ? { comments: p.comments as never } : {}),
        ...(p.aiGenerated !== undefined ? { aiGenerated: p.aiGenerated } : {}),
        ...(p.aiJobId !== undefined ? { aiJobId: p.aiJobId } : {}),
        ...(p.entityRef !== undefined ? { entityRef: p.entityRef } : {}),
        ...(p.approvedBy !== undefined ? { approvedBy: p.approvedBy } : {}),
        ...(p.approvedAt !== undefined ? { approvedAt: p.approvedAt } : {}),
        ...(p.publishedAt !== undefined ? { publishedAt: p.publishedAt } : {}),
        ...(p.plannedOn !== undefined ? { plannedOn: toDate(p.plannedOn) } : {}),
      },
    });
  },
  async due(today) {
    return (
      await prisma.contentDraft.findMany({
        where: { status: 'scheduled', plannedOn: { lte: toDate(today)! } },
        orderBy: { plannedOn: 'asc' },
      })
    ).map(rowOf);
  },
  async byEntityRef(ref) {
    const r = await prisma.contentDraft.findFirst({ where: { entityRef: ref } });
    return r ? rowOf(r) : null;
  },
};

export async function liveContentDeps(): Promise<ContentDeps> {
  return {
    now: () => new Date(),
    store: prismaContentStore,
    products: async (skus, locale) => {
      if (!skus.length) return [];
      const rows = await prisma.product.findMany({
        where: { sku: { in: skus }, status: 'ACTIVE' },
        include: { translations: true },
      });
      return rows.flatMap((p) => {
        const t =
          p.translations.find((x) => x.locale === locale) ??
          p.translations.find((x) => x.locale === 'ro');
        return t ? [{ name: t.name, description: (t.descriptionShort ?? '').slice(0, 300) }] : [];
      });
    },
    createGuide: async (body, locale, adminId) => {
      const v = validateGuideForm(guideFormOf(body, locale));
      if (!v.data) return { ok: false, errors: v.errors };
      // lazy: the Guides module pulls in the audit and Next cache helpers
      const { saveGuide } = await import('@/server/admin/guides');
      const r = await saveGuide(adminId, null, v.data);
      if (!r.ok) return r;
      await prisma.guide.update({ where: { id: r.id }, data: { aiGenerated: true } });
      return { ok: true, id: r.id };
    },
    publishGuide: async (guideId) => {
      const g = await prisma.guide.findUnique({ where: { id: guideId } });
      if (!g) return false;
      if (!g.published)
        await prisma.guide.update({
          where: { id: guideId },
          data: { published: true, publishedAt: g.publishedAt ?? new Date() },
        });
      return true;
    },
    siteHost: async () => {
      try {
        return new URL((await getStoreInfo()).siteUrl).hostname;
      } catch {
        return '';
      }
    },
    ai: await liveDeps(),
    promptContext: (locale) =>
      loadPromptContext(guideDraftV1, locale, { learningsArea: 'content' }),
  };
}
