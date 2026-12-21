import {
  renderExamplesBlock,
  renderGlossaryBlock,
  renderVoiceBlock,
  type BrandVoice,
  type GlossaryRow,
  type VoiceLocale,
} from '@/domain/growth/brand-voice';
import { renderLearningsBlock } from '@/domain/growth/seo-suggestions';
import { getBrandVoice, getGlossary, loadExamples } from './brand-voice';
import { activeLearnings } from './learning';
import type { PromptDef } from './prompts/types';
import type { AiTaskDef } from './runner';

export type PromptContext = {
  voice: BrandVoice;
  glossary: GlossaryRow[];
  /** The languages whose glossary terms the task needs (the target language, plus the source for translations). */
  glossaryLocales: VoiceLocale[];
  examples: string[];
  /** Lessons from measured results (S8.3), newest first; part of the cached prefix. */
  learnings?: string[];
};

/**
 * The stable, cacheable front of a request, in the order SPEC-GROWTH ch. 6 prescribes: system prompt, brand voice,
 * glossary, examples. Empty blocks are left out (the API rejects empty text blocks). Everything here depends only
 * on the settings, never on the item being processed, so two requests of a task share these exact bytes.
 */
export function assemblePrefix(system: string, ctx: PromptContext): string[] {
  return [
    system,
    renderVoiceBlock(ctx.voice),
    renderGlossaryBlock(ctx.glossary, ctx.glossaryLocales),
    renderExamplesBlock(ctx.examples),
    renderLearningsBlock(ctx.learnings ?? []),
  ].filter((b) => b.trim() !== '');
}

/** Binds a registry prompt to its context, giving the runner's task definition. */
export function makeTask<I, O>(def: PromptDef<I, O>, ctx: PromptContext): AiTaskDef<I, O> {
  const prefix = assemblePrefix(def.system, ctx);
  return {
    kind: def.kind,
    promptVersion: def.version,
    prefix: () => prefix,
    user: def.user,
    schema: def.outputSchema,
    mockOutput: def.mockOutput,
  };
}

export async function loadPromptContext<I, O>(
  def: PromptDef<I, O>,
  locale: VoiceLocale,
  opts: { glossaryLocales?: VoiceLocale[]; learningsArea?: string } = {},
): Promise<PromptContext> {
  return {
    voice: await getBrandVoice(locale),
    glossary: await getGlossary(),
    glossaryLocales: opts.glossaryLocales ?? [locale],
    examples: def.channel ? await loadExamples(def.channel, locale) : [],
    learnings: opts.learningsArea ? await activeLearnings(opts.learningsArea) : [],
  };
}
