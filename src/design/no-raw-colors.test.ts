import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../', import.meta.url).pathname;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe('design discipline', () => {
  const files = [...walk(join(ROOT, 'src/components')), ...walk(join(ROOT, 'app'))].filter((f) =>
    /\.(tsx?|css)$/.test(f),
  );

  it('has no raw hex/rgb colors or arbitrary color utilities in components and pages', () => {
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      if (/#[0-9a-fA-F]{6,8}\b|['"`\s(:]#[0-9a-fA-F]{3}\b/.test(src)) offenders.push(`${f}: hex`);
      if (/\b(?:rgb|hsl)a?\(/.test(src)) offenders.push(`${f}: rgb/hsl`);
      if (/-\[#|-\[rgb|-\[hsl/.test(src)) offenders.push(`${f}: arbitrary color`);
    }
    expect(offenders).toEqual([]);
  });
});
