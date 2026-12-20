import type { AiTask } from '@/domain/growth/ai-cost';
import type { PromptDef } from './types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the registry holds prompts of every input type
const prompts = new Map<string, PromptDef<any, any>>();

const key = (kind: string, version: number) => `${kind}.v${version}`;

/** Registers a prompt; the same task and version twice is a programming error. */
export function definePrompt<I, O>(def: PromptDef<I, O>): PromptDef<I, O> {
  if (!Number.isInteger(def.version) || def.version < 1)
    throw new Error(`bad prompt version for ${def.kind}`);
  if (prompts.has(key(def.kind, def.version)))
    throw new Error(`prompt ${key(def.kind, def.version)} is already defined`);
  prompts.set(key(def.kind, def.version), def);
  return def;
}

export function getPrompt(kind: AiTask, version: number) {
  return prompts.get(key(kind, version)) ?? null;
}

/** The newest version of a task's prompt, which is the one new jobs use. */
export function latestPrompt(kind: AiTask) {
  let best: PromptDef<unknown, unknown> | null = null;
  for (const p of prompts.values())
    if (p.kind === kind && (!best || p.version > best.version)) best = p;
  return best;
}

export const allPrompts = () => [...prompts.values()];
/** Test hook. */
export const clearPrompts = () => prompts.clear();
