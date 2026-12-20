import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DEFAULT_BATCH_DISCOUNT_PERCENT, DEFAULT_PRICES } from '@/domain/growth/ai-cost';
import { defaultVoice, parseBrandVoice } from '@/domain/growth/brand-voice';
import { createMockProvider } from './mock';
import { assemblePrefix, makeTask, type PromptContext } from './prompt';
import type { PromptDef } from './prompts/types';
import { runAiMany, type AiDeps } from './runner';
import { memoryStore } from './test-support';

const def: PromptDef<{ sku: string }, { title: string }> = {
  kind: 'meta',
  version: 3,
  channel: 'meta',
  system: 'You write meta titles for a bags and travel shop.',
  user: (i) => `Product ${i.sku}`,
  outputSchema: z.object({ title: z.string() }),
  mockOutput: (i) => ({ title: `T ${i.sku}` }),
};
const ctx = (over: Partial<PromptContext> = {}): PromptContext => ({
  voice: defaultVoice('ro'),
  glossary: [{ ro: 'valiză', hu: 'bőrönd', en: 'suitcase' }],
  glossaryLocales: ['ro'],
  examples: ['Valiză de cabină, 38 L, ușoară'],
  ...over,
});

describe('assemblePrefix', () => {
  it('orders system, brand voice, glossary, examples', () => {
    const p = assemblePrefix(def.system, ctx());
    expect(p).toHaveLength(4);
    expect(p[0]).toBe(def.system);
    expect(p[1]).toContain('BRAND VOICE (ro)');
    expect(p[2]).toContain('GLOSSARY');
    expect(p[3]).toContain('APPROVED EXAMPLES');
  });
  it('leaves empty blocks out instead of sending empty text', () => {
    const p = assemblePrefix(def.system, ctx({ glossary: [], examples: [] }));
    expect(p).toHaveLength(2);
    expect(p.every((b) => b.trim() !== '')).toBe(true);
  });
  it('a change of examples only changes the last block, so the earlier ones stay cached', () => {
    const a = assemblePrefix(def.system, ctx());
    const b = assemblePrefix(def.system, ctx({ examples: ['Altă valiză, 55 L'] }));
    expect(b.slice(0, 3)).toEqual(a.slice(0, 3));
    expect(b[3]).not.toBe(a[3]);
  });
  it('a change of the voice changes the second block onwards, not the system prompt', () => {
    const a = assemblePrefix(def.system, ctx());
    const b = assemblePrefix(def.system, ctx({ voice: parseBrandVoice('ro', { tone: 'Altfel' }) }));
    expect(b[0]).toBe(a[0]);
    expect(b[1]).not.toBe(a[1]);
  });
});

describe('cached prefix across requests', () => {
  const deps = (
    provider = createMockProvider(),
  ): AiDeps & {
    provider: ReturnType<typeof createMockProvider>;
    store: ReturnType<typeof memoryStore>;
  } => ({
    store: memoryStore(),
    provider,
    settings: {
      budgetMicro: 20_000_000,
      batchDiscountPercent: DEFAULT_BATCH_DISCOUNT_PERCENT,
      routes: {},
      prices: DEFAULT_PRICES,
    },
    now: () => new Date('2026-12-10T10:00:00Z'),
  });

  it('is byte-identical between two requests of the task, only the item part differs', async () => {
    const d = deps();
    const task = makeTask(def, ctx());
    await runAiMany(task, [{ sku: 'A' }], { now: true, deps: d });
    await runAiMany(task, [{ sku: 'B' }], { now: true, deps: d });
    const [first, second] = d.provider.calls;
    expect(Buffer.from(first!.prefix.join('\u0000'))).toEqual(
      Buffer.from(second!.prefix.join('\u0000')),
    );
    expect(first!.user).not.toBe(second!.user);
  });

  it('is also identical when the context is loaded again from equal settings', async () => {
    const d = deps();
    await runAiMany(makeTask(def, ctx()), [{ sku: 'A' }], { now: true, deps: d });
    await runAiMany(makeTask(def, ctx()), [{ sku: 'B' }], { now: true, deps: d });
    expect(d.provider.calls[0]!.prefix).toEqual(d.provider.calls[1]!.prefix);
    // The mock books the second call as a cache read, the way the real API does for an identical prefix.
    const [j1, j2] = d.store.rows;
    expect(j1!.cacheWriteTokens).toBeGreaterThan(0);
    expect(j2!.cacheReadTokens).toBe(j1!.cacheWriteTokens);
  });

  it('records the prompt version on the job', async () => {
    const d = deps();
    await runAiMany(makeTask(def, ctx()), [{ sku: 'A' }], { now: true, deps: d });
    expect(d.store.rows[0]!.promptVersion).toBe(3);
  });
});
