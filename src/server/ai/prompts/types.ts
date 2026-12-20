import type { ZodType } from 'zod';
import type { AiTask } from '@/domain/growth/ai-cost';
import type { Channel } from '@/domain/growth/brand-voice';

/**
 * One versioned prompt of the registry (`prompts/<task>.v<N>.ts`): the system text, how an input becomes the
 * per-item message, the output schema and the recorded answer for the mock. Changing any of it means a new
 * version (the number lands in `AiJob.promptVersion`, so measurements stay comparable).
 */
export type PromptDef<I, O> = {
  kind: AiTask;
  version: number;
  /** The channel whose approved examples and corrections go into the prompt, if the task writes copy. */
  channel?: Channel;
  system: string;
  user: (input: I) => string;
  outputSchema: ZodType<O>;
  mockOutput: (input: I) => O;
};
