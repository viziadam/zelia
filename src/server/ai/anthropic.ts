import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import type { AiUsage } from '@/domain/growth/ai-cost';
import {
  AiProviderError,
  parseStructured,
  type AiBatchItem,
  type AiProviderErrorKind,
  type AiBatchResult,
  type AiCompletion,
  type AiProvider,
  type AiRequest,
} from './provider';

const REQUEST_TIMEOUT_MS = 180_000;
/** The SDK retries 408/409/429/5xx with exponential backoff; two retries, as the spec asks. */
const MAX_RETRIES = 2;

/** Maps the SDK's typed errors to the provider's own small set. */
export function mapError(e: unknown): AiProviderError {
  if (e instanceof AiProviderError) return e;
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new AiProviderError('timeout');
  if (e instanceof Anthropic.APIConnectionError) return new AiProviderError('network');
  if (e instanceof Anthropic.RateLimitError) return new AiProviderError('rate_limit');
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError)
    return new AiProviderError('auth');
  if (e instanceof Anthropic.BadRequestError)
    return new AiProviderError('bad_request', 'bad_request');
  if (e instanceof Anthropic.APIError) {
    if (e.status === 529) return new AiProviderError('overloaded');
    if (e.status === 429) return new AiProviderError('rate_limit');
    return new AiProviderError('unknown', `http_${e.status ?? 'error'}`);
  }
  return new AiProviderError('unknown');
}

const usageOf = (u: Anthropic.Usage): AiUsage => ({
  inputTokens: u.input_tokens ?? 0,
  outputTokens: u.output_tokens ?? 0,
  cacheReadTokens: u.cache_read_input_tokens ?? 0,
  cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
});

/** Why a response cannot be processed (only `end_turn` is): refusal, cut-off answer or anything unexpected. */
function stopError(message: Anthropic.Message): AiProviderErrorKind | null {
  if (message.stop_reason === 'end_turn') return null;
  if (message.stop_reason === 'refusal') return 'refused';
  if (message.stop_reason === 'max_tokens') return 'truncated';
  return 'invalid_output';
}

const textOf = (message: Anthropic.Message): string =>
  message.content
    .filter((b): b is Anthropic.TextBlock => b.type === 'text')
    .map((b) => b.text)
    .join('');

/** A response as a validated completion; a failure keeps its usage because the tokens were billed. */
export function completionFromMessage(message: Anthropic.Message, req: AiRequest): AiCompletion {
  const usage = usageOf(message.usage);
  const err = stopError(message);
  if (err) throw new AiProviderError(err, `stop_reason ${message.stop_reason}`, usage);
  return {
    output: parseStructured(textOf(message), req.schema, usage),
    usage,
    model: message.model,
  };
}

/** The prefix blocks as system text, each marked cacheable (the API allows four breakpoints, the last four are used). */
function systemBlocks(prefix: string[]): Anthropic.TextBlockParam[] {
  return prefix.map((text, i) => ({
    type: 'text' as const,
    text,
    ...(i >= prefix.length - 4 ? { cache_control: { type: 'ephemeral' as const } } : {}),
  }));
}

function params(req: AiRequest) {
  const format = zodOutputFormat(req.schema);
  return {
    model: req.model,
    max_tokens: req.maxTokens,
    system: systemBlocks(req.prefix),
    messages: [{ role: 'user' as const, content: req.user }],
    // `parse` is a function and does not serialise; the batch endpoint only needs the schema.
    output_config: {
      effort: req.effort,
      format: { type: 'json_schema' as const, schema: format.schema },
    },
  };
}

export function createAnthropicProvider(opts: { apiKey: string; client?: Anthropic }): AiProvider {
  const client =
    opts.client ??
    new Anthropic({ apiKey: opts.apiKey, maxRetries: MAX_RETRIES, timeout: REQUEST_TIMEOUT_MS });
  return {
    id: 'anthropic',
    async ping() {
      try {
        await client.messages.countTokens({
          model: 'claude-haiku-5-5',
          messages: [{ role: 'user', content: 'ping' }],
        });
      } catch (e) {
        throw mapError(e);
      }
    },
    async complete(req) {
      let message: Anthropic.Message;
      try {
        message = await client.messages.create(params(req));
      } catch (e) {
        throw mapError(e);
      }
      return completionFromMessage(message, req);
    },
    async submitBatch(items: AiBatchItem[]) {
      try {
        const batch = await client.messages.batches.create({
          requests: items.map((i) => ({ custom_id: i.customId, params: params(i.request) })),
        });
        return { batchId: batch.id };
      } catch (e) {
        throw mapError(e);
      }
    },
    async fetchBatch(batchId) {
      try {
        const batch = await client.messages.batches.retrieve(batchId);
        if (batch.processing_status !== 'ended') return { done: false, results: [] };
        const results: AiBatchResult[] = [];
        for await (const item of await client.messages.batches.results(batchId)) {
          const r = item.result;
          if (r.type === 'succeeded') {
            results.push({
              customId: item.custom_id,
              model: r.message.model,
              usage: usageOf(r.message.usage),
              text: textOf(r.message),
              error: stopError(r.message),
            });
          } else {
            results.push({
              customId: item.custom_id,
              model: '',
              usage: null,
              text: null,
              error: r.type === 'errored' ? 'unknown' : 'timeout',
            });
          }
        }
        return { done: true, results };
      } catch (e) {
        throw mapError(e);
      }
    },
  };
}
