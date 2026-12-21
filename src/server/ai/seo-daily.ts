import type { VoiceLocale } from '@/domain/growth/brand-voice';
import type { Opportunity, PageFact } from '@/domain/growth/opportunities';
import { emptyPriceFacts, type FieldKind } from '@/domain/growth/quality-checks';
import type { RecType } from '@/domain/growth/recommendations';
import {
  cleanIdeas,
  metaFieldsFor,
  planDaily,
  type MetaField,
  type PageKind,
  type PlannedTask,
  type SuggestionTask,
} from '@/domain/growth/seo-suggestions';
import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';
import { detectOpportunities, takenOpportunityKeys } from '@/server/growth/opportunities';
import {
  createRecommendation,
  liveRecDeps,
  type NewRecommendation,
  type RecDeps,
} from '@/server/growth/recommendations';
import { getStoreInfo } from '@/server/store-settings';
import type { PromptDef } from './prompts/types';
import { loadPromptContext, makeTask, type PromptContext } from './prompt';
import {
  categoryTextOutput,
  categoryTextV1,
  type CategoryTextInput,
} from './prompts/category-text.v1';
import { metaOutput, metaV1, type MetaInput } from './prompts/meta.v1';
import { seoIdeasOutput, seoIdeasV1, type SeoIdeasInput } from './prompts/seo-ideas.v1';
import { liveDeps, runAiMany, type AiDeps } from './runner';
import { runQualityGate, type GateFacts, type GateItem } from './quality-gate';

/** Everything a task was built from, kept on the job so its answer can be turned into a recommendation later. */
export type SuggestionContext = {
  opp: Opportunity;
  pageKind: PageKind;
  entityId: string | null;
  locale: VoiceLocale;
  name: string;
  facts: string;
  currentTitle: string | null;
  currentDescription: string | null;
  existingText: string | null;
  queries: string[];
  productNames: string[];
  offered: { url: string; name: string }[];
  fields: MetaField[];
};

export type SuggestionStatus = 'pending' | 'done' | 'gate_failed' | 'failed';
export type SuggestionRow = {
  id: string;
  key: string;
  task: SuggestionTask;
  aiJobId: string | null;
  context: SuggestionContext;
  status: SuggestionStatus;
  detail: string[];
};

/** Where the daily tasks live; the runner talks to this, unit tests use an in-memory one. */
export interface SuggestionStore {
  create(row: Pick<SuggestionRow, 'key' | 'task' | 'aiJobId' | 'context'>): Promise<SuggestionRow>;
  pending(limit: number): Promise<SuggestionRow[]>;
  update(
    id: string,
    patch: Partial<Pick<SuggestionRow, 'status' | 'detail' | 'aiJobId'>>,
  ): Promise<void>;
}

export type SeoDailyDeps = {
  ai: AiDeps;
  store: SuggestionStore;
  rec: RecDeps;
  /** Builds the prompt context (voice, glossary, learnings) for a language. */
  promptContext: (locale: VoiceLocale, task: SuggestionTask) => Promise<PromptContext>;
  gateFacts: (ctx: SuggestionContext) => Promise<GateFacts>;
  now: () => Date;
};

const VOICE_AREA = 'seo';

export async function liveSeoDeps(): Promise<SeoDailyDeps> {
  const info = await getStoreInfo();
  const host = (() => {
    try {
      return new URL(info.siteUrl).hostname;
    } catch {
      return '';
    }
  })();
  return {
    ai: await liveDeps(),
    store: prismaSuggestionStore,
    rec: liveRecDeps,
    promptContext: (locale, task) =>
      loadPromptContext(
        (task === 'meta'
          ? metaV1
          : task === 'category_text'
            ? categoryTextV1
            : seoIdeasV1) as PromptDef<unknown, unknown>,
        locale,
        { learningsArea: VOICE_AREA },
      ),
    gateFacts: async (ctx) => ({
      prices: emptyPriceFacts(), // a meta text or category text claims no price at all
      product: { text: `${ctx.name}\n${ctx.facts}` },
      links: { ownHosts: host ? [host] : [], requireUtm: false },
    }),
    now: () => new Date(),
  };
}

// ---- submitting ---------------------------------------------------------------------------------------------------

export type SubmitResult = {
  planned: number;
  created: number;
  gateFailed: number;
  failed: number;
  stopped: string | null;
};

/**
 * Sends the planned tasks to the AI: one batch per task type and language (half price, ready within the day),
 * or at once for the "generate now" button. Tasks whose answer is already there (a reused identical job, or a
 * sync call) turn into recommendations immediately; the rest wait for `collectSeoSuggestions`.
 */
export async function submitSeoSuggestions(
  tasks: readonly { planned: PlannedTask; context: SuggestionContext }[],
  opts: { now?: boolean; deps: SeoDailyDeps },
): Promise<SubmitResult> {
  const { deps } = opts;
  const res: SubmitResult = {
    planned: tasks.length,
    created: 0,
    gateFailed: 0,
    failed: 0,
    stopped: null,
  };
  const groups = new Map<string, (typeof tasks)[number][]>();
  for (const t of tasks) {
    const k = `${t.planned.task}:${t.context.locale}`;
    groups.set(k, [...(groups.get(k) ?? []), t]);
  }
  for (const group of groups.values()) {
    const { task } = group[0]!.planned;
    const locale = group[0]!.context.locale;
    const pc = await deps.promptContext(locale, task);
    let outcomes;
    if (task === 'meta') {
      const def = makeTask(metaV1, pc);
      outcomes = await runAiMany(
        def,
        group.map((g) => metaInput(g.context)),
        { now: opts.now, deps: deps.ai },
      );
    } else if (task === 'category_text') {
      const def = makeTask(categoryTextV1, pc);
      outcomes = await runAiMany(
        def,
        group.map((g) => categoryInput(g.context)),
        { now: opts.now, deps: deps.ai },
      );
    } else {
      const def = makeTask(seoIdeasV1, pc);
      outcomes = await runAiMany(
        def,
        group.map((g) => ideasInput(g.context)),
        { now: opts.now, deps: deps.ai },
      );
    }
    for (const [i, g] of group.entries()) {
      const o = outcomes[i]!;
      if (o.status === 'skipped') {
        res.stopped = o.reason;
        continue;
      }
      const row = await deps.store.create({
        key: g.context.opp.key,
        task,
        aiJobId:
          o.status === 'failed' || o.status === 'queued' || o.status === 'done' ? o.jobId : null,
        context: g.context,
      });
      if (o.status === 'failed') {
        await deps.store.update(row.id, { status: 'failed', detail: [o.error] });
        res.failed += 1;
      } else if (o.status === 'done') {
        const r = await processSuggestion(row, o.output, o.jobId, deps);
        res[r === 'done' ? 'created' : 'gateFailed'] += 1;
      }
    }
  }
  return res;
}

const metaInput = (c: SuggestionContext): MetaInput => ({
  locale: c.locale,
  pageKind: c.pageKind === 'category' ? 'category' : 'product',
  name: c.name,
  currentTitle: c.currentTitle,
  currentDescription: c.currentDescription,
  facts: c.facts,
  queries: c.queries,
  fields: c.fields,
});
const categoryInput = (c: SuggestionContext): CategoryTextInput => ({
  locale: c.locale,
  name: c.name,
  existingText: c.existingText,
  queries: c.queries,
  productNames: c.productNames,
});
const ideasInput = (c: SuggestionContext): SeoIdeasInput => ({
  locale: c.locale,
  url: c.opp.url ?? '',
  name: c.name,
  queries: c.queries,
  offered: c.offered,
});

/** Worker step: tasks whose batch job has finished become recommendations (or end as failed / gate_failed). */
export async function collectSeoSuggestions(
  deps?: SeoDailyDeps,
): Promise<{ created: number; ended: number }> {
  const d = deps ?? (await liveSeoDeps());
  const out = { created: 0, ended: 0 };
  for (const row of await d.store.pending(100)) {
    if (!row.aiJobId) continue;
    const job = await d.ai.store.get(row.aiJobId);
    if (!job || job.status === 'PENDING') continue;
    out.ended += 1;
    if (job.status === 'FAILED') {
      await d.store.update(row.id, { status: 'failed', detail: [job.error ?? 'failed'] });
      continue;
    }
    const r = await processSuggestion(row, job.output, job.id, d);
    if (r === 'done') out.created += 1;
  }
  return out;
}

// ---- turning an answer into recommendations ---------------------------------------------------------------------

const gateKind = (task: SuggestionTask, field?: MetaField): FieldKind =>
  task === 'meta' ? (field === 'seoTitle' ? 'meta_title' : 'meta_description') : 'body';

/** The first text that passes the quality gate, or the reasons all of them failed. */
async function firstPassing(
  candidates: string[],
  item: Omit<GateItem, 'text'>,
  facts: GateFacts,
  deps: SeoDailyDeps,
  task: SuggestionTask,
): Promise<{ text: string; jobIds: string[] } | { reasons: string[] }> {
  const reasons: string[] = [];
  const pc = await deps.promptContext(item.locale, task);
  for (const text of candidates) {
    if (!text.trim()) continue;
    const g = await runQualityGate(
      { ...item, text },
      { facts, deps: deps.ai, voice: pc.voice, glossary: pc.glossary },
    );
    if (g.status === 'passed') return { text: g.text, jobIds: g.jobIds };
    reasons.push(...g.reasons);
  }
  return { reasons: [...new Set(reasons)] };
}

const num = (v: unknown) => Number(v) || 0;
const pct = (v: unknown) => (num(v) / 100).toFixed(2).replace(/\.00$/, '');

function rationaleFor(o: Opportunity): { why: string; impact: string } {
  const e = o.evidence;
  const impact = `~${o.score} extra kattintás / 28 nap`;
  if (o.rule === 'ctr_gap')
    return {
      why: `„${e.query}”: ${e.impressions} megjelenés, CTR ${pct(e.ctr)}% a ${pct(e.expectedCtr)}% várható helyett.`,
      impact,
    };
  if (o.rule === 'near_first_page')
    return {
      why: `Az oldal az első oldal mögött áll (átlagpozíció ${(num(e.position) / 100).toFixed(1)}), ${e.impressions} megjelenéssel.`,
      impact,
    };
  if (o.rule === 'cannibalization')
    return { why: `„${e.query}”-re több saját oldal verseng.`, impact };
  return { why: 'Hiányzó vagy rossz méretű meta.', impact };
}

/**
 * Checks the answer of one task and makes its recommendations. Every text goes through the quality gate; a task
 * whose texts all fail it ends as `gate_failed` and puts nothing in the inbox.
 */
export async function processSuggestion(
  row: SuggestionRow,
  output: unknown,
  aiJobId: string,
  deps: SeoDailyDeps,
): Promise<'done' | 'gate_failed' | 'failed'> {
  const c = row.context;
  const facts = await deps.gateFacts(c);
  const why = rationaleFor(c.opp);
  const base = {
    evidence: { key: c.opp.key, rule: c.opp.rule, ...c.opp.evidence } as Prisma.InputJsonValue,
    source: 'ai' as const,
    aiJobId,
    expectedImpact: why.impact,
  };
  const recs: NewRecommendation[] = [];
  const reasons: string[] = [];

  if (row.task === 'meta') {
    const parsed = metaOutput.safeParse(output);
    if (!parsed.success || !c.entityId || c.pageKind === 'other') {
      await deps.store.update(row.id, { status: 'failed', detail: ['bad_output'] });
      return 'failed';
    }
    for (const field of c.fields) {
      const candidates = parsed.data.variants.map(
        (v) => (field === 'seoTitle' ? v.title : v.description) ?? '',
      );
      const r = await firstPassing(
        candidates,
        { channel: 'meta', field: gateKind('meta', field), locale: c.locale },
        facts,
        deps,
        'meta',
      );
      if ('reasons' in r) {
        reasons.push(...r.reasons);
        continue;
      }
      const missing = field === 'seoDescription' && !(c.currentDescription ?? '').trim();
      const type: RecType = missing ? 'missing_meta_description' : 'meta_rewrite';
      recs.push({
        ...base,
        type,
        title: `${field === 'seoTitle' ? 'Meta-cím' : 'Meta-leírás'} ${missing ? 'pótlása' : 'javítása'}: ${c.name}`,
        rationale: `${why.why} A javaslat 3 változatból az első, amelyik átment a minőségkapun.`,
        proposed: { kind: c.pageKind, id: c.entityId, locale: c.locale, field, text: r.text },
      });
    }
  } else if (row.task === 'category_text') {
    const parsed = categoryTextOutput.safeParse(output);
    if (!parsed.success || !c.entityId) {
      await deps.store.update(row.id, { status: 'failed', detail: ['bad_output'] });
      return 'failed';
    }
    const r = await firstPassing(
      [parsed.data.text],
      { channel: 'category_text', field: 'body', locale: c.locale },
      facts,
      deps,
      'category_text',
    );
    if ('reasons' in r) reasons.push(...r.reasons);
    else
      recs.push({
        ...base,
        type: 'category_text',
        title: `Kategóriaszöveg bővítése: ${c.name}`,
        rationale: why.why,
        proposed: { kind: 'category', id: c.entityId, locale: c.locale, text: r.text },
      });
  } else {
    const parsed = seoIdeasOutput.safeParse(output);
    if (!parsed.success) {
      await deps.store.update(row.id, { status: 'failed', detail: ['bad_output'] });
      return 'failed';
    }
    const from = c.opp.url ?? '';
    const ideas = cleanIdeas(parsed.data, from, new Set(c.offered.map((o) => o.url)));
    for (const l of ideas.internalLinks)
      recs.push({
        ...base,
        type: 'internal_link',
        title: `Belső link: ${c.name} → ${l.anchor}`,
        rationale: why.why,
        proposed: { fromUrl: from, toUrl: l.toUrl, anchor: l.anchor },
      });
    if (ideas.guideIdea) {
      const text = `${ideas.guideIdea.title}\n${ideas.guideIdea.outline.join('\n')}`;
      const r = await firstPassing(
        [text],
        { channel: 'guide', field: 'body', locale: c.locale },
        facts,
        deps,
        'ideas',
      );
      if ('reasons' in r) reasons.push(...r.reasons);
      else
        recs.push({
          ...base,
          type: 'guide_idea',
          title: `Útmutató-ötlet: ${ideas.guideIdea.title}`,
          rationale: why.why,
          proposed: {
            title: ideas.guideIdea.title,
            outline: ideas.guideIdea.outline,
            queries: c.queries,
            locale: c.locale,
          },
        });
    }
  }

  let made = 0;
  for (const r of recs) if (await createRecommendation(r, deps.now(), deps.rec)) made += 1;
  if (made === 0) {
    await deps.store.update(row.id, {
      status: 'gate_failed',
      detail: reasons.length ? reasons : ['nothing_to_suggest'],
    });
    return 'gate_failed';
  }
  await deps.store.update(row.id, { status: 'done', detail: reasons });
  return 'done';
}

// ---- the daily run ------------------------------------------------------------------------------------------------

const stripHtml = (s: string) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Builds the prompt facts of a planned task from the live catalogue. Null when the page no longer exists. */
async function contextFor(
  p: PlannedTask,
  pages: readonly PageFact[],
  queriesOf: (url: string) => string[],
): Promise<SuggestionContext | null> {
  const { opp, pageKind } = p;
  const url = opp.url;
  const page = pages.find((x) => x.url === url);
  if (!url || !page || !opp.locale) return null;
  const locale = page.locale;
  const queries = queriesOf(url);
  const offered = pages
    .filter((x) => x.locale === locale && x.url !== url)
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 8)
    .map((x) => ({ url: x.url, name: x.name ?? x.url }));
  const ctx: SuggestionContext = {
    opp,
    pageKind,
    entityId: page.id,
    locale,
    name: page.name ?? '',
    facts: '',
    currentTitle: page.seoTitle,
    currentDescription: page.seoDescription,
    existingText: null,
    queries,
    productNames: [],
    offered,
    fields: p.task === 'meta' ? metaFieldsFor(opp) : [],
  };
  if (pageKind === 'product') {
    const t = await prisma.productTranslation.findUnique({
      where: { productId_locale: { productId: page.id, locale } },
      select: { name: true, descriptionShort: true, descriptionLong: true },
    });
    if (!t) return null;
    ctx.name = t.name;
    ctx.facts = [t.descriptionShort, stripHtml(t.descriptionLong ?? '')]
      .filter(Boolean)
      .join('\n')
      .slice(0, 1500);
  } else if (pageKind === 'category') {
    const t = await prisma.categoryTranslation.findUnique({
      where: { categoryId_locale: { categoryId: page.id, locale } },
      select: { name: true, description: true, categoryBottomText: true },
    });
    if (!t) return null;
    ctx.name = t.name;
    ctx.existingText = t.categoryBottomText;
    ctx.facts = stripHtml(t.description ?? '').slice(0, 1000);
    const products = await prisma.productCategory.findMany({
      where: { categoryId: page.id, product: { status: 'ACTIVE' } },
      take: 8,
      select: {
        product: { select: { translations: { where: { locale }, select: { name: true } } } },
      },
    });
    ctx.productNames = products.flatMap((x) => x.product.translations.map((t2) => t2.name));
  }
  return ctx.name ? ctx : null;
}

export type DailyResult = SubmitResult & { found: number };

/**
 * The daily SEO run: detect the opportunities, leave out what already has a recommendation, plan the biggest few
 * and send them to the AI. Without a connection or budget it does nothing and costs nothing.
 */
export async function runSeoDaily(
  opts: { now?: boolean; limit?: number; deps?: SeoDailyDeps; at?: Date } = {},
): Promise<DailyResult> {
  const deps = opts.deps ?? (await liveSeoDeps());
  const at = opts.at ?? deps.now();
  const report = await detectOpportunities(at);
  const taken = await takenOpportunityKeys(at);
  const kinds = new Map(report.pages.map((p) => [p.url, p.kind] as const));
  const open = report.list.filter((o) => !taken.has(o.key));
  const plan = planDaily(open, (u) => (u ? (kinds.get(u) ?? 'other') : 'other'), opts.limit ?? 10);

  const rows = await prisma.$queryRaw<{ page: string; query: string }[]>`
    SELECT page, query FROM "SearchQueryDaily"
     WHERE page = ANY(${plan.map((p) => p.opp.url ?? '')}::text[])
     GROUP BY page, query ORDER BY SUM(impressions) DESC`;
  const queriesOf = (url: string) =>
    rows
      .filter((r) => r.page === url)
      .slice(0, 5)
      .map((r) => r.query);

  const tasks: { planned: PlannedTask; context: SuggestionContext }[] = [];
  for (const planned of plan) {
    const context = await contextFor(planned, report.pages, queriesOf);
    if (context) tasks.push({ planned, context });
  }
  const r = await submitSeoSuggestions(tasks, { now: opts.now, deps });
  return { ...r, found: open.length };
}

// ---- Prisma store ------------------------------------------------------------------------------------------------

type PrismaJob = Awaited<ReturnType<typeof prisma.suggestionJob.findFirstOrThrow>>;
const toRow = (r: PrismaJob): SuggestionRow => ({
  id: r.id,
  key: r.key,
  task: r.task as SuggestionTask,
  aiJobId: r.aiJobId,
  context: r.context as unknown as SuggestionContext,
  status: r.status as SuggestionStatus,
  detail: Array.isArray(r.detail) ? (r.detail as string[]) : [],
});

export const prismaSuggestionStore: SuggestionStore = {
  async create(row) {
    return toRow(
      await prisma.suggestionJob.create({
        data: { ...row, context: row.context as unknown as Prisma.InputJsonValue },
      }),
    );
  },
  async pending(limit) {
    return (
      await prisma.suggestionJob.findMany({
        where: { status: 'pending' },
        orderBy: { createdAt: 'asc' },
        take: limit,
      })
    ).map(toRow);
  },
  async update(id, patch) {
    await prisma.suggestionJob.update({
      where: { id },
      data: {
        ...(patch.status
          ? { status: patch.status, finishedAt: patch.status === 'pending' ? null : new Date() }
          : {}),
        ...(patch.detail ? { detail: patch.detail as unknown as Prisma.InputJsonValue } : {}),
        ...(patch.aiJobId !== undefined ? { aiJobId: patch.aiJobId } : {}),
      },
    });
  },
};
