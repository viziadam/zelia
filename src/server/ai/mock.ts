import { createHash } from 'node:crypto';
import type { AiUsage } from '@/domain/growth/ai-cost';
import {
  AiProviderError,
  type AiBatchItem,
  type AiBatchResult,
  type AiCompletion,
  type AiProvider,
  type AiRequest,
} from './provider';

const approxTokens = (s: string): number => Math.ceil(s.length / 4);

/**
 * Provider for tests and development: no network, answers with the recorded `mockOutput` of the request and
 * reports usage the way the real API does (the first request with a prefix writes the cache, later ones read it).
 */
export function createMockProvider(opts: { batchPollsUntilDone?: number } = {}): AiProvider & {
  /** Test hook: the requests that were sent, in order. */
  readonly calls: AiRequest[];
} {
  const calls: AiRequest[] = [];
  const cached = new Set<string>();
  const batches = new Map<string, { items: AiBatchItem[]; polls: number }>();
  let seq = 0;

  function complete(req: AiRequest): AiCompletion {
    calls.push(req);
    if (req.mockOutput === undefined)
      throw new AiProviderError('bad_request', 'mock has no recorded output');
    const parsed = req.schema.safeParse(req.mockOutput);
    if (!parsed.success)
      throw new AiProviderError('invalid_output', parsed.error.message.slice(0, 300));
    const prefix = req.prefix.join('\n');
    const key = createHash('sha256').update(req.model).update(prefix).digest('hex');
    const prefixTokens = approxTokens(prefix);
    const hit = cached.has(key);
    cached.add(key);
    const usage: AiUsage = {
      inputTokens: approxTokens(req.user),
      outputTokens: approxTokens(JSON.stringify(parsed.data)),
      cacheReadTokens: hit ? prefixTokens : 0,
      cacheWriteTokens: hit ? 0 : prefixTokens,
    };
    return { output: parsed.data, usage, model: req.model };
  }

  return {
    id: 'mock',
    calls,
    async ping() {},
    async complete(req) {
      return complete(req);
    },
    async submitBatch(items) {
      const batchId = `mock_batch_${++seq}`;
      batches.set(batchId, { items, polls: 0 });
      return { batchId };
    },
    async fetchBatch(batchId) {
      const b = batches.get(batchId);
      // A batch this process does not know (e.g. after a restart) is reported ended and empty.
      if (!b) return { done: true, results: [] };
      b.polls += 1;
      if (b.polls <= (opts.batchPollsUntilDone ?? 0)) return { done: false, results: [] };
      const results: AiBatchResult[] = b.items.map((i) => {
        try {
          const c = complete(i.request);
          return {
            customId: i.customId,
            model: c.model,
            usage: c.usage,
            text: JSON.stringify(c.output),
            error: null,
          };
        } catch (e) {
          return {
            customId: i.customId,
            model: i.request.model,
            usage: null,
            text: null,
            error: e instanceof AiProviderError ? e.kind : 'unknown',
          };
        }
      });
      // Real batches return results in any order.
      return { done: true, results: results.reverse() };
    },
  };
}
