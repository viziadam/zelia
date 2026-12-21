import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { allPrompts, clearPrompts, definePrompt, getPrompt, latestPrompt } from './registry';
import type { PromptDef } from './types';

const make = (version: number): PromptDef<string, string> => ({
  kind: 'meta',
  version,
  system: `v${version}`,
  user: (s) => s,
  outputSchema: z.string(),
  mockOutput: (s) => s,
});

afterEach(clearPrompts);

describe('prompt registry', () => {
  it('finds a prompt by task and version, and the latest version for new jobs', () => {
    definePrompt(make(1));
    definePrompt(make(2));
    expect(getPrompt('meta', 1)?.system).toBe('v1');
    expect(latestPrompt('meta')?.version).toBe(2);
    expect(latestPrompt('email')).toBeNull();
    expect(allPrompts()).toHaveLength(2);
  });
  it('refuses a duplicate version: a prompt change must be a new version', () => {
    definePrompt(make(1));
    expect(() => definePrompt(make(1))).toThrow(/already defined/);
  });
  it('refuses an invalid version', () => {
    expect(() => definePrompt(make(0))).toThrow();
    expect(() => definePrompt(make(1.5))).toThrow();
  });
});
