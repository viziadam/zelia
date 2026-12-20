import type { ZodType } from 'zod';
import type { AiUsage, Effort } from '@/domain/growth/ai-cost';

/** One structured-output request. The AI never receives personal data: callers pass only aggregated or product data. */
export type AiRequest = {
  /**
   * The stable part, in render order (system prompt, brand voice, glossary, examples). It must be byte-identical
   * between requests of one task so the provider's prompt cache hits; the changing data goes to `user`.
   */
  prefix: string[];
  user: string;
  model: string;
  effort: Effort;
  maxTokens: number;
  schema: ZodType;
  /** What the mock provider answers (recorded response); real providers ignore it. */
  mockOutput?: unknown;
};

export type AiCompletion = {
  /** Already validated against the request's schema. */
  output: unknown;
  usage: AiUsage;
  model: string;
};

export type AiBatchItem = { customId: string; request: AiRequest };
/**
 * One finished batch request. The batch holds no schema, so the answer comes back as text and the caller
 * validates it with `parseStructured` against the schema of the task. `usage` is set whenever tokens were billed.
 */
export type AiBatchResult = {
  customId: string;
  model: string;
  usage: AiUsage | null;
  text: string | null;
  error: AiProviderErrorKind | null;
};

export type AiProviderErrorKind =
  | 'rate_limit'
  | 'overloaded'
  | 'timeout'
  | 'network'
  | 'auth'
  | 'bad_request'
  | 'refused'
  | 'truncated'
  | 'invalid_output'
  | 'unknown';

/** Failures that may succeed through the (asynchronous, rate-limit friendly) batch path. */
export const DEFERRABLE: readonly AiProviderErrorKind[] = ['rate_limit', 'overloaded'];

export class AiProviderError extends Error {
  constructor(
    readonly kind: AiProviderErrorKind,
    message?: string,
    /** What the failed attempt still cost (e.g. a truncated answer is billed). */
    readonly usage?: AiUsage,
  ) {
    super(message ?? kind);
    this.name = 'AiProviderError';
  }
}

/** Parses and validates an answer; throws `invalid_output` (with the usage that was billed) if it does not fit. */
export function parseStructured(text: string, schema: ZodType, usage?: AiUsage): unknown {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiProviderError('invalid_output', 'not json', usage);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success)
    throw new AiProviderError('invalid_output', parsed.error.message.slice(0, 300), usage);
  return parsed.data;
}

export interface AiProvider {
  readonly id: 'anthropic' | 'mock';
  /** A free request that proves the credentials work (token counting); nothing is billed. */
  ping(): Promise<void>;
  complete(req: AiRequest): Promise<AiCompletion>;
  /** Submits the items as one asynchronous batch and returns its id. */
  submitBatch(items: AiBatchItem[]): Promise<{ batchId: string }>;
  /** `done` is false while the batch is processing; results arrive in any order, matched by `customId`. */
  fetchBatch(batchId: string): Promise<{ done: boolean; results: AiBatchResult[] }>;
}
