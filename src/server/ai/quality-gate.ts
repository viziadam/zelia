import type { BrandVoice, Channel, GlossaryRow, VoiceLocale } from '@/domain/growth/brand-voice';
import {
  extractUrls,
  fixFeedback,
  lowScores,
  runDeterministicChecks,
  type FieldKind,
  type Issue,
  type LinkRules,
  type PriceFacts,
  type ProductFacts,
  type Scores,
} from '@/domain/growth/quality-checks';
import { getBrandVoice, getGlossary } from './brand-voice';
import type { LinkProbe } from './link-probe';
import { makeTask } from './prompt';
import { qualityCheckV1 } from './prompts/quality-check.v1';
import { runAi, type AiDeps } from './runner';

export type GateItem = { channel: Channel; field: FieldKind; locale: VoiceLocale; text: string };

/** What the gate may check the text against: all of it comes from the database, never from the AI. */
export type GateFacts = { prices: PriceFacts; product: ProductFacts; links: LinkRules };

export type GateOptions = {
  facts: GateFacts;
  /** Asks the generating model for a corrected text given the reasons; null/same text = no fix. */
  rewrite?: (feedback: string[], text: string) => Promise<string | null>;
  /** Checks that an own-domain link answers; without one the links are not fetched. */
  probeLink?: LinkProbe;
  deps?: AiDeps;
  /** Brand voice and glossary for the editor prompt; loaded from the database when absent. */
  voice?: BrandVoice;
  glossary?: GlossaryRow[];
};

/** `not_run`: the cheap checks already failed, so the editor was not paid for. */
export type EditorState = 'scored' | 'not_run' | 'not_connected' | 'unavailable';
export type GateResult = {
  status: 'passed' | 'needs_changes';
  /** The text after the (at most one) fix round. */
  text: string;
  fixed: boolean;
  issues: Issue[];
  scores: Scores | null;
  editor: EditorState;
  /** Why the text needs changes; empty when it passed. */
  reasons: string[];
  /** The `AiJob` ids of the editor calls, for the cost report and the content factory. */
  jobIds: string[];
};

async function deadLinks(text: string, links: LinkRules, probe: LinkProbe): Promise<Issue[]> {
  const own = new Set(links.ownHosts.flatMap((h) => [h.toLowerCase(), `www.${h.toLowerCase()}`]));
  const out: Issue[] = [];
  for (const raw of new Set(extractUrls(text))) {
    let host: string;
    try {
      host = new URL(raw).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (own.has(host) && !(await probe(raw)))
      out.push({ code: 'dead_link', severity: 'error', detail: raw });
  }
  return out;
}

/**
 * The quality gate of SPEC-GROWTH ch. 5 point 4: deterministic checks first (cheap, no AI), then the AI editor's
 * scores. Anything below the bar gets ONE fix round with the generating model; if it is still below the bar the
 * text is `needs_changes` with the reasons. The gate never publishes anything: callers decide what to do with it.
 */
export async function runQualityGate(item: GateItem, opts: GateOptions): Promise<GateResult> {
  const voice = opts.voice ?? (await getBrandVoice(item.locale));
  const glossary = opts.glossary ?? (await getGlossary());
  const promptCtx = { voice, glossary, glossaryLocales: [item.locale], examples: [] };
  const task = makeTask(qualityCheckV1, promptCtx);
  const jobIds: string[] = [];

  let text = item.text;
  let fixed = false;
  for (let attempt = 0; ; attempt++) {
    const issues = runDeterministicChecks(text, {
      field: item.field,
      locale: item.locale,
      voice,
      prices: opts.facts.prices,
      product: opts.facts.product,
      links: opts.facts.links,
    });
    if (opts.probeLink) issues.push(...(await deadLinks(text, opts.facts.links, opts.probeLink)));
    const hasErrors = issues.some((i) => i.severity === 'error');

    // The editor is only paid for when the cheap checks are clean.
    let scores: Scores | null = null;
    let notes: string[] = [];
    let editor: EditorState = hasErrors ? 'not_run' : 'scored';
    if (!hasErrors) {
      const outcome = await runAi(
        task,
        { channel: item.channel, field: item.field, locale: item.locale, text },
        { now: true, deps: opts.deps },
      );
      if (outcome.status === 'done') {
        jobIds.push(outcome.jobId);
        const { notes: n, ...s } = outcome.output;
        scores = s;
        notes = n;
        for (const c of lowScores(s))
          issues.push({ code: 'editor_low_score', severity: 'error', detail: `${c} ${s[c]}/5` });
      } else {
        editor =
          outcome.status === 'skipped' && outcome.reason === 'not_connected'
            ? 'not_connected'
            : 'unavailable';
      }
    }

    const failing = issues.some((i) => i.severity === 'error');
    const editorMissing = !hasErrors && scores === null;
    // Without a connection the human-written text is judged by the cheap checks alone; if the editor was
    // expected but could not run (budget, error) the text is not cleared.
    if (!failing && !(editorMissing && editor === 'unavailable')) {
      return { status: 'passed', text, fixed, issues, scores, editor, reasons: [], jobIds };
    }
    const feedback = fixFeedback(issues, scores, notes);
    if (editorMissing && editor === 'unavailable') feedback.push('editor_unavailable');

    if (attempt === 0 && opts.rewrite && failing) {
      const next = await opts.rewrite(feedback, text);
      if (next && next.trim() !== '' && next !== text) {
        text = next;
        fixed = true;
        continue;
      }
    }
    return {
      status: 'needs_changes',
      text,
      fixed,
      issues,
      scores,
      editor,
      reasons: feedback,
      jobIds,
    };
  }
}
