import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, 'fonts');

describe('self-hosted fonts', () => {
  it('stay small: on a slow phone the font bytes compete with the scripts (S4.5)', () => {
    const files = readdirSync(DIR).filter((f) => f.endsWith('.woff2'));
    expect(files.sort()).toEqual([
      'fraunces-ext.woff2',
      'fraunces-latin.woff2',
      'inter-ext.woff2',
      'inter-latin.woff2',
    ]);
    const total = files.reduce((sum, f) => sum + statSync(join(DIR, f)).size, 0);
    expect(total).toBeLessThan(100 * 1024);
  });
});
