import type { Prisma } from '@/generated/prisma/client';
import type { VoiceLocale } from '@/domain/growth/brand-voice';
import type { Issue } from '@/domain/growth/quality-checks';
import {
  FIELD_KEYS,
  protectFields,
  restoreFields,
  toFieldSet,
  type FieldSet,
} from '@/domain/growth/translation-draft';
import {
  canMoveDraft,
  sameMarkup,
  uniqueSlug,
  type DraftStatus,
} from '@/domain/growth/translate-protect';
import { prisma } from '@/server/db';
import { slugify } from '@/lib/slug';
import { getBrandVoice, recordEditFeedback } from './brand-voice';
import { loadPromptContext, makeTask, type PromptContext } from './prompt';
import {
  translationOutput,
  translationV1,
  type TranslationInput,
  type TranslationOutput,
} from './prompts/translation.v1';
import { liveDeps, runAiMany, type AiDeps } from './runner';

export type DraftRow = {
  id: string;
  entity: string;
  entityId: string;
  locale: VoiceLocale;
  sourceLocale: VoiceLocale;
  source: FieldSet;
  name: string | null;
  descriptionShort: string | null;
  descriptionLong: string | null;
  status: DraftStatus;
  error: string | null;
  issues: Issue[];
  aiJobId: string | null;
  createdAt: Date;
};
export type NewDraft = Pick<
  DraftRow,
  'entity' | 'entityId' | 'locale' | 'sourceLocale' | 'source' | 'aiJobId'
>;
export type DraftPatch = Partial<
  Pick<
    DraftRow,
    'name' | 'descriptionShort' | 'descriptionLong' | 'status' | 'error' | 'issues' | 'aiJobId'
  > & { decidedBy: string | null; decidedAt: Date | null }
>;
export type ProductTranslationWrite = {
  productId: string;
  locale: VoiceLocale;
  name: string;
  descriptionShort: string | null;
  descriptionLong: string | null;
};

/** Where drafts and the products live; the service talks to this, unit tests use an in-memory one. */
export interface DraftStore {
  hasOpen(entity: string, entityId: string, locale: VoiceLocale): Promise<boolean>;
  create(d: NewDraft): Promise<DraftRow>;
  get(id: string): Promise<DraftRow | null>;
  list(statuses: DraftStatus[], limit: number): Promise<DraftRow[]>;
  update(id: string, patch: DraftPatch): Promise<void>;
  /** Slugs of the product translations of a language (to keep the new one unique). */
  takenSlugs(locale: VoiceLocale): Promise<Set<string>>;
  /** Existing slug of the product in that language, if it has a translation row already. */
  currentSlug(productId: string, locale: VoiceLocale): Promise<string | null>;
  writeProductTranslation(w: ProductTranslationWrite & { slug: string }): Promise<void>;
}

export type TranslatorDeps = {
  ai: AiDeps;
  store: DraftStore;
  /** The prompt context (voice, glossary of both languages) for a target language. */
  context: (from: VoiceLocale, to: VoiceLocale) => Promise<PromptContext>;
  voice: (locale: VoiceLocale) => Promise<{ bannedPhrases: string[]; aiCliches: string[] }>;
  now: () => Date;
};

export async function liveTranslatorDeps(): Promise<TranslatorDeps> {
  return {
    ai: await liveDeps(),
    store: prismaDraftStore,
    context: (from, to) => loadPromptContext(translationV1, to, { glossaryLocales: [from, to] }),
    voice: getBrandVoice,
    now: () => new Date(),
  };
}

export type TranslationRequest = {
  entityId: string;
  from: VoiceLocale;
  to: VoiceLocale;
  source: Partial<FieldSet>;
};
export type RequestResult = {
  /** Drafts created (ready now, or waiting for their batch). */
  created: number;
  skipped: { open: number; empty: number; unprotectable: number };
  /** `budget_exhausted`, `not_connected` … when the AI layer refused the rest. */
  stopped: string | null;
  failed: number;
};

const pairKey = (r: TranslationRequest) => `${r.from}>${r.to}`;

/**
 * Asks Claude for the missing product translations. One draft (and one AI job) per product and language; a
 * product that already has an open draft for the language is skipped. `now` runs the calls at once (the "now"
 * button), otherwise they go into one batch (half price, ready within the day). Nothing is published: the
 * drafts wait for the owner's approval.
 */
export async function requestProductTranslations(
  requests: TranslationRequest[],
  opts: { now?: boolean; deps?: TranslatorDeps } = {},
): Promise<RequestResult> {
  const deps = opts.deps ?? (await liveTranslatorDeps());
  const res: RequestResult = {
    created: 0,
    skipped: { open: 0, empty: 0, unprotectable: 0 },
    stopped: null,
    failed: 0,
  };
  const groups = new Map<string, TranslationRequest[]>();
  for (const r of requests) groups.set(pairKey(r), [...(groups.get(pairKey(r)) ?? []), r]);

  for (const group of groups.values()) {
    const { from, to } = group[0]!;
    const work: { req: TranslationRequest; source: FieldSet; input: TranslationInput }[] = [];
    for (const req of group) {
      const source = toFieldSet(req.source);
      if (!source.name) {
        res.skipped.empty += 1;
        continue;
      }
      if (await deps.store.hasOpen('product', req.entityId, to)) {
        res.skipped.open += 1;
        continue;
      }
      const prepared = protectFields(source);
      if (!prepared) {
        res.skipped.unprotectable += 1;
        continue;
      }
      const text = (k: (typeof FIELD_KEYS)[number]) => {
        const i = prepared.keys.indexOf(k);
        return i < 0 ? null : prepared.texts[i]!;
      };
      work.push({
        req,
        source,
        input: {
          from,
          to,
          name: text('name')!,
          descriptionShort: text('descriptionShort'),
          descriptionLong: text('descriptionLong'),
        },
      });
    }
    if (!work.length) continue;
    const task = makeTask(translationV1, await deps.context(from, to));
    const outcomes = await runAiMany(
      task,
      work.map((w) => w.input),
      { now: opts.now, deps: deps.ai },
    );
    for (const [i, w] of work.entries()) {
      const o = outcomes[i]!;
      if (o.status === 'skipped') {
        res.stopped = o.reason;
        continue;
      }
      const draft = await deps.store.create({
        entity: 'product',
        entityId: w.req.entityId,
        locale: to,
        sourceLocale: from,
        source: w.source,
        aiJobId:
          o.status === 'queued' || o.status === 'done' || o.status === 'failed' ? o.jobId : null,
      });
      res.created += 1;
      if (o.status === 'done') await fillDraft(deps, draft, o.output);
      else if (o.status === 'failed') {
        await deps.store.update(draft.id, { status: 'failed', error: o.error });
        res.failed += 1;
      }
    }
  }
  return res;
}

/** Restores the markup of a finished translation and stores it as a `ready` draft (or `failed`). */
async function fillDraft(
  deps: TranslatorDeps,
  draft: DraftRow,
  output: TranslationOutput,
): Promise<void> {
  const prepared = protectFields(draft.source);
  if (!prepared) {
    await deps.store.update(draft.id, { status: 'failed', error: 'unprotectable' });
    return;
  }
  const texts = prepared.keys.map((k) => output[k] ?? '');
  const voice = await deps.voice(draft.locale);
  const r = restoreFields(prepared, texts, { locale: draft.locale, voice });
  if (!r.ok) {
    await deps.store.update(draft.id, { status: 'failed', error: r.error });
    return;
  }
  await deps.store.update(draft.id, {
    status: 'ready',
    error: null,
    name: r.fields.name,
    descriptionShort: r.fields.descriptionShort,
    descriptionLong: r.fields.descriptionLong,
    issues: r.issues,
  });
}

/**
 * Worker step: pending drafts whose batch job has finished become `ready` (or `failed`); the ones still waiting
 * stay. Returns how many changed.
 */
export async function fillTranslationDrafts(deps?: TranslatorDeps): Promise<number> {
  const d = deps ?? (await liveTranslatorDeps());
  let changed = 0;
  for (const draft of await d.store.list(['pending'], 200)) {
    if (!draft.aiJobId) continue;
    const job = await d.ai.store.get(draft.aiJobId);
    if (!job || job.status === 'PENDING') continue;
    if (job.status === 'FAILED') {
      await d.store.update(draft.id, { status: 'failed', error: job.error ?? 'failed' });
    } else {
      const parsed = translationOutput.safeParse(job.output);
      if (!parsed.success)
        await d.store.update(draft.id, { status: 'failed', error: 'bad_output' });
      else await fillDraft(d, draft, parsed.data);
    }
    changed += 1;
  }
  return changed;
}

export type DecideResult =
  | { ok: true }
  | { ok: false; code: 'not_found' | 'not_ready' | 'name_required' | 'markup_changed' };

export type DraftEdit = Pick<DraftRow, 'name' | 'descriptionShort' | 'descriptionLong'>;

const trimOrNull = (v: string | null | undefined): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

/**
 * Publishes a ready draft as the product's translation. The owner may have edited the texts; an edit may not
 * drop or change tags and variables of the source. The slug follows the translated name, unique per language.
 */
export async function approveDraft(
  id: string,
  edit: DraftEdit,
  adminUserId: string,
  deps: Pick<TranslatorDeps, 'store' | 'now'>,
): Promise<DecideResult & { productId?: string }> {
  const draft = await deps.store.get(id);
  if (!draft) return { ok: false, code: 'not_found' };
  if (draft.status !== 'ready' || !canMoveDraft('ready', 'approved'))
    return { ok: false, code: 'not_ready' };
  const final: DraftEdit = {
    name: trimOrNull(edit.name),
    descriptionShort: trimOrNull(edit.descriptionShort),
    descriptionLong: trimOrNull(edit.descriptionLong),
  };
  if (!final.name) return { ok: false, code: 'name_required' };
  for (const k of ['descriptionShort', 'descriptionLong'] as const) {
    const src = draft.source[k];
    if (src !== null && final[k] !== null && !sameMarkup(src, final[k]!))
      return { ok: false, code: 'markup_changed' };
    if (src === null) final[k] = null;
  }
  if (!sameMarkup(draft.source.name ?? '', final.name))
    return { ok: false, code: 'markup_changed' };
  const locale = draft.locale;
  const slug =
    (await deps.store.currentSlug(draft.entityId, locale)) ??
    uniqueSlug(slugify(final.name) || 'product', await deps.store.takenSlugs(locale));
  await deps.store.writeProductTranslation({
    productId: draft.entityId,
    locale,
    slug,
    name: final.name,
    descriptionShort: final.descriptionShort,
    descriptionLong: final.descriptionLong,
  });
  await deps.store.update(id, {
    status: 'approved',
    name: final.name,
    descriptionShort: final.descriptionShort,
    descriptionLong: final.descriptionLong,
    decidedBy: adminUserId,
    decidedAt: deps.now(),
  });
  return { ok: true, productId: draft.entityId };
}

export async function rejectDraft(
  id: string,
  adminUserId: string,
  deps: Pick<TranslatorDeps, 'store' | 'now'>,
): Promise<DecideResult> {
  const draft = await deps.store.get(id);
  if (!draft) return { ok: false, code: 'not_found' };
  if (!canMoveDraft(draft.status, 'rejected')) return { ok: false, code: 'not_ready' };
  await deps.store.update(id, {
    status: 'rejected',
    decidedBy: adminUserId,
    decidedAt: deps.now(),
  });
  return { ok: true };
}

/** Keeps the owner's corrections as examples for later translations (only meaningful edits are stored). */
export async function recordDraftFeedback(draft: DraftRow, edit: DraftEdit): Promise<void> {
  for (const k of FIELD_KEYS) {
    const before = draft[k];
    const after = edit[k];
    if (before && after && before !== after)
      await recordEditFeedback({
        channel: 'product_copy',
        locale: draft.locale,
        before,
        after,
        entityRef: `product:${draft.entityId}:${k}`,
      });
  }
}

// ---- Prisma store ---------------------------------------------------------------------------------------------

type PrismaDraft = Awaited<ReturnType<typeof prisma.translationDraft.findFirstOrThrow>>;
const toDraft = (r: PrismaDraft): DraftRow => ({
  id: r.id,
  entity: r.entity,
  entityId: r.entityId,
  locale: r.locale,
  sourceLocale: r.sourceLocale,
  source: toFieldSet((r.source ?? {}) as Partial<FieldSet>),
  name: r.name,
  descriptionShort: r.descriptionShort,
  descriptionLong: r.descriptionLong,
  status: r.status as DraftStatus,
  error: r.error,
  issues: Array.isArray(r.issues) ? (r.issues as Issue[]) : [],
  aiJobId: r.aiJobId,
  createdAt: r.createdAt,
});

export const prismaDraftStore: DraftStore = {
  async hasOpen(entity, entityId, locale) {
    return (
      (await prisma.translationDraft.count({
        where: { entity, entityId, locale, status: { in: ['pending', 'ready'] } },
      })) > 0
    );
  },
  async create(d) {
    return toDraft(
      await prisma.translationDraft.create({
        data: { ...d, source: d.source as Prisma.InputJsonValue },
      }),
    );
  },
  async get(id) {
    const r = await prisma.translationDraft.findUnique({ where: { id } });
    return r ? toDraft(r) : null;
  },
  async list(statuses, limit) {
    return (
      await prisma.translationDraft.findMany({
        where: { status: { in: statuses } },
        orderBy: { createdAt: 'desc' },
        take: limit,
      })
    ).map(toDraft);
  },
  async update(id, patch) {
    const { issues, ...rest } = patch;
    await prisma.translationDraft.update({
      where: { id },
      data: { ...rest, ...(issues ? { issues: issues as unknown as Prisma.InputJsonValue } : {}) },
    });
  },
  async takenSlugs(locale) {
    return new Set(
      (await prisma.productTranslation.findMany({ where: { locale }, select: { slug: true } })).map(
        (r) => r.slug,
      ),
    );
  },
  async currentSlug(productId, locale) {
    const r = await prisma.productTranslation.findUnique({
      where: { productId_locale: { productId, locale } },
      select: { slug: true },
    });
    return r?.slug ?? null;
  },
  async writeProductTranslation(w) {
    const existing = await prisma.productTranslation.findUnique({
      where: { productId_locale: { productId: w.productId, locale: w.locale } },
    });
    // Text the owner already wrote in that language is never overwritten: the draft fills what is empty.
    const keep = (current: string | null | undefined, next: string | null) =>
      current && current.trim() !== '' ? current : next;
    const short = keep(existing?.descriptionShort, w.descriptionShort);
    const long = keep(existing?.descriptionLong, w.descriptionLong);
    const data = {
      name: keep(existing?.name, w.name)!,
      descriptionShort: short,
      descriptionLong: long,
      nameAi: existing?.name?.trim() ? existing.nameAi : true,
      descriptionAi:
        (existing?.descriptionShort?.trim() || existing?.descriptionLong?.trim()
          ? existing.descriptionAi
          : false) ||
        (!existing?.descriptionShort?.trim() && w.descriptionShort !== null) ||
        (!existing?.descriptionLong?.trim() && w.descriptionLong !== null),
    };
    await prisma.productTranslation.upsert({
      where: { productId_locale: { productId: w.productId, locale: w.locale } },
      create: { productId: w.productId, locale: w.locale, slug: w.slug, ...data },
      update: data,
    });
  },
};
