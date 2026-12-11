import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../messages/admin/en.json';
import hu from '../../messages/admin/hu.json';

const ROOT = join(__dirname, '..', '..');
const DIRS = ['app/admin', 'src/components/admin', 'src/server/admin', 'src/admin'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return files(full);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function has(messages: unknown, key: string): boolean {
  let cur: unknown = messages;
  for (const part of key.split('.')) {
    if (cur == null || typeof cur !== 'object') return false;
    cur = (cur as Record<string, unknown>)[part];
  }
  return typeof cur === 'string';
}

// Literal keys only: `t('orders.title')`; template-literal keys are covered by the e2e language walk.
const LITERAL_KEY = /\bt\(\s*'([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z0-9_]+)+)'/g;

describe('admin message keys used in code', () => {
  const used = new Map<string, string>();
  for (const dir of DIRS) {
    for (const file of files(join(ROOT, dir))) {
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(LITERAL_KEY)) used.set(m[1]!, file.slice(ROOT.length + 1));
    }
  }

  it('finds a plausible number of keys (guards the regex)', () => {
    expect(used.size).toBeGreaterThan(300);
  });

  it('every literal key exists in the Hungarian and the English messages', () => {
    const missing = [...used].filter(([key]) => !has(hu, key) || !has(en, key));
    expect(missing.map(([key, file]) => `${key} (${file})`)).toEqual([]);
  });
});
