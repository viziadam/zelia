/**
 * Planning and checking of the daily AI suggestions (SPEC-GROWTH S8.2). Pure: which opportunities get which AI
 * task, which meta fields to write, how the answers are validated, how learnings reach the prompt.
 */
import type { Opportunity } from './opportunities';

export type SuggestionTask = 'meta' | 'category_text' | 'ideas';
export type PageKind = 'product' | 'category' | 'other';
export type MetaField = 'seoTitle' | 'seoDescription';

/** The AI tasks an opportunity needs; rules the machine can solve alone (404, alt) need none. */
export function tasksFor(opp: Opportunity, pageKind: PageKind): SuggestionTask[] {
  switch (opp.rule) {
    case 'ctr_gap':
    case 'weak_meta':
      return pageKind === 'other' ? [] : ['meta'];
    case 'near_first_page':
      return pageKind === 'category' ? ['category_text', 'ideas'] : ['ideas'];
    case 'cannibalization':
      return ['ideas'];
    default:
      return [];
  }
}

/** Which meta fields to rewrite: both for a CTR gap, only what is wrong for a weak meta. */
export function metaFieldsFor(opp: Opportunity): MetaField[] {
  if (opp.rule === 'ctr_gap') return ['seoTitle', 'seoDescription'];
  const problems = Array.isArray(opp.evidence.problems) ? opp.evidence.problems : [];
  const fields: MetaField[] = [];
  if (problems.some((p) => String(p).startsWith('description_'))) fields.push('seoDescription');
  if (problems.includes('title_long')) fields.push('seoTitle');
  return fields;
}

export type PlannedTask = { opp: Opportunity; task: SuggestionTask; pageKind: PageKind };

/** The day's work: the biggest opportunities first, at most `limit` AI tasks in total (the cost stays small). */
export function planDaily(
  opps: readonly Opportunity[],
  kindOf: (url: string | null) => PageKind,
  limit = 10,
): PlannedTask[] {
  const out: PlannedTask[] = [];
  for (const opp of opps) {
    const pageKind = kindOf(opp.url);
    for (const task of tasksFor(opp, pageKind)) {
      if (out.length >= limit) return out;
      out.push({ opp, task, pageKind });
    }
  }
  return out;
}

// ---- answers ------------------------------------------------------------------------------------------------------

export type IdeasOutput = {
  internalLinks: { toUrl: string; anchor: string }[];
  guideIdea: { title: string; outline: string[] } | null;
};

/**
 * Keeps only what can be trusted: a link goes to one of the own pages the model was offered (never an invented
 * address, never the page itself), with a short anchor; a guide idea needs a title and an outline.
 */
export function cleanIdeas(
  out: IdeasOutput,
  fromUrl: string,
  offered: ReadonlySet<string>,
): IdeasOutput {
  const seen = new Set<string>();
  const internalLinks = out.internalLinks
    .map((l) => ({ toUrl: l.toUrl.trim(), anchor: l.anchor.trim() }))
    .filter((l) => {
      if (!offered.has(l.toUrl) || l.toUrl === fromUrl || l.anchor === '' || l.anchor.length > 80)
        return false;
      if (seen.has(l.toUrl)) return false;
      seen.add(l.toUrl);
      return true;
    })
    .slice(0, 3);
  const g = out.guideIdea;
  const outline = g?.outline.map((x) => x.trim()).filter(Boolean) ?? [];
  const guideIdea =
    g && g.title.trim() !== '' && outline.length >= 3
      ? { title: g.title.trim(), outline: outline.slice(0, 8) }
      : null;
  return { internalLinks, guideIdea };
}

/** The learnings block of a prompt: short lessons from measured results, newest first, at most 20. */
export function renderLearningsBlock(insights: readonly string[]): string {
  const list = insights
    .map((i) => i.trim())
    .filter(Boolean)
    .slice(0, 20);
  return list.length
    ? `LEARNINGS FROM MEASURED RESULTS (apply them):\n${list.map((i) => `- ${i}`).join('\n')}`
    : '';
}
