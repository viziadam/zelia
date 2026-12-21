import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createAnthropicProvider, mapError } from './anthropic';
import { AiProviderError, type AiRequest } from './provider';

const schema = z.object({ title: z.string() });
const req: AiRequest = {
  prefix: ['system prompt', 'brand voice', 'glossary', 'examples', 'extra'],
  user: 'product A',
  model: 'claude-sonnet-5-5',
  effort: 'medium',
  maxTokens: 4000,
  schema,
};
const message = (over: Partial<Anthropic.Message> = {}): Anthropic.Message =>
  ({
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [{ type: 'text', text: '{"title":"Hello"}' }],
    stop_reason: 'end_turn',
    stop_sequence: null,
    usage: {
      input_tokens: 120,
      output_tokens: 30,
      cache_read_input_tokens: 5000,
      cache_creation_input_tokens: 700,
    },
    ...over,
  }) as unknown as Anthropic.Message;

function fake(overrides: Record<string, unknown> = {}) {
  const create = vi.fn(async (..._args: unknown[]) => message());
  const batches = {
    create: vi.fn(async (..._args: unknown[]) => ({ id: 'msgbatch_1' })),
    retrieve: vi.fn(async () => ({ processing_status: 'ended' })),
    results: vi.fn(async () =>
      (async function* () {
        yield { custom_id: 'job_b', result: { type: 'succeeded', message: message() } };
        yield { custom_id: 'job_a', result: { type: 'errored', error: { type: 'error' } } };
        yield { custom_id: 'job_c', result: { type: 'expired' } };
        yield {
          custom_id: 'job_d',
          result: { type: 'succeeded', message: message({ stop_reason: 'refusal' }) },
        };
      })(),
    ),
    ...overrides,
  };
  const client = { messages: { create, batches } } as unknown as Anthropic;
  return { client, create, batches };
}

describe('sync request', () => {
  it('sends the prefix as cacheable system blocks, the effort and the JSON schema, and nothing else tunable', async () => {
    const f = fake();
    const p = createAnthropicProvider({ apiKey: 'k', client: f.client });
    const done = await p.complete(req);
    expect(done).toEqual({
      output: { title: 'Hello' },
      model: 'claude-sonnet-5-5',
      usage: { inputTokens: 120, outputTokens: 30, cacheReadTokens: 5000, cacheWriteTokens: 700 },
    });
    const body = f.create.mock.calls[0]![0] as unknown as Record<string, unknown>;
    expect(body).toMatchObject({
      model: 'claude-sonnet-5-5',
      max_tokens: 4000,
      messages: [{ role: 'user', content: 'product A' }],
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
    });
    expect(body).not.toHaveProperty('temperature');
    expect(body).not.toHaveProperty('thinking');
    const system = body.system as { text: string; cache_control?: unknown }[];
    expect(system.map((b) => b.text)).toEqual(req.prefix);
    // Four breakpoints at most: the last four blocks carry one.
    expect(system.map((b) => !!b.cache_control)).toEqual([false, true, true, true, true]);
    const format = (body.output_config as { format: { schema: Record<string, unknown> } }).format;
    expect(JSON.stringify(format.schema)).toContain('title');
  });

  it('processes only end_turn: a refusal and a cut-off answer are errors that keep their usage', async () => {
    for (const [stop, kind] of [
      ['refusal', 'refused'],
      ['max_tokens', 'truncated'],
      ['tool_use', 'invalid_output'],
    ] as const) {
      const f = fake();
      f.create.mockResolvedValueOnce(message({ stop_reason: stop }));
      const p = createAnthropicProvider({ apiKey: 'k', client: f.client });
      const err = await p.complete(req).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(AiProviderError);
      expect(err).toMatchObject({ kind, usage: { outputTokens: 30 } });
    }
  });

  it('rejects an answer that is not valid for the schema', async () => {
    const f = fake();
    f.create.mockResolvedValueOnce(
      message({ content: [{ type: 'text', text: '{"title":5}' }] as never }),
    );
    const p = createAnthropicProvider({ apiKey: 'k', client: f.client });
    await expect(p.complete(req)).rejects.toMatchObject({ kind: 'invalid_output' });
    f.create.mockResolvedValueOnce(message({ content: [{ type: 'text', text: 'hi' }] as never }));
    await expect(p.complete(req)).rejects.toMatchObject({ kind: 'invalid_output' });
  });

  it('maps API errors to the small set the runner understands', async () => {
    const h = new Headers();
    const cases: [unknown, string][] = [
      [new Anthropic.RateLimitError(429, {}, 'x', h), 'rate_limit'],
      [new Anthropic.InternalServerError(529, {}, 'x', h), 'overloaded'],
      [new Anthropic.AuthenticationError(401, {}, 'x', h), 'auth'],
      [new Anthropic.PermissionDeniedError(403, {}, 'x', h), 'auth'],
      [new Anthropic.BadRequestError(400, {}, 'x', h), 'bad_request'],
      [new Anthropic.APIConnectionTimeoutError(), 'timeout'],
      [new Anthropic.APIConnectionError({ message: 'down' }), 'network'],
      [new Anthropic.InternalServerError(500, {}, 'x', h), 'unknown'],
      [new Error('boom'), 'unknown'],
    ];
    for (const [e, kind] of cases) expect(mapError(e).kind).toBe(kind);
  });
});

describe('batch', () => {
  it('submits one request per item with the job id as custom_id', async () => {
    const f = fake();
    const p = createAnthropicProvider({ apiKey: 'k', client: f.client });
    const r = await p.submitBatch([
      { customId: 'job_a', request: req },
      { customId: 'job_b', request: { ...req, user: 'product B' } },
    ]);
    expect(r).toEqual({ batchId: 'msgbatch_1' });
    const arg = f.batches.create.mock.calls[0]![0] as unknown as {
      requests: { custom_id: string; params: Record<string, unknown> }[];
    };
    expect(arg.requests.map((x) => x.custom_id)).toEqual(['job_a', 'job_b']);
    expect(arg.requests[1]!.params).toMatchObject({
      model: 'claude-sonnet-5-5',
      messages: [{ role: 'user', content: 'product B' }],
    });
    // Must survive JSON serialisation (no functions from the zod helper).
    expect(() => JSON.parse(JSON.stringify(arg))).not.toThrow();
  });

  it('reports a batch that is still processing', async () => {
    const f = fake({ retrieve: vi.fn(async () => ({ processing_status: 'in_progress' })) });
    const p = createAnthropicProvider({ apiKey: 'k', client: f.client });
    expect(await p.fetchBatch('msgbatch_1')).toEqual({ done: false, results: [] });
    expect(f.batches.results).not.toHaveBeenCalled();
  });

  it('returns the results of an ended batch keyed by custom_id, in whatever order they arrive', async () => {
    const f = fake();
    const p = createAnthropicProvider({ apiKey: 'k', client: f.client });
    const { done, results } = await p.fetchBatch('msgbatch_1');
    expect(done).toBe(true);
    const by = Object.fromEntries(results.map((r) => [r.customId, r]));
    expect(by.job_b).toMatchObject({
      text: '{"title":"Hello"}',
      error: null,
      usage: { cacheReadTokens: 5000, cacheWriteTokens: 700 },
    });
    expect(by.job_a).toMatchObject({ text: null, error: 'unknown', usage: null });
    expect(by.job_c).toMatchObject({ error: 'timeout' });
    expect(by.job_d).toMatchObject({ error: 'refused', usage: { outputTokens: 30 } });
  });
});
