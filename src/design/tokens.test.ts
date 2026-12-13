import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { generateTokensCss } from './tokens';

describe('design tokens', () => {
  it('src/styles/tokens.css is up to date (run `pnpm tokens`)', () => {
    const file = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
    const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
    expect(norm(file)).toBe(norm(generateTokensCss()));
  });
  it('contains the key brand colors and type utilities', () => {
    const css = generateTokensCss();
    expect(css).toContain('--color-accent-clay: #A84F2B;');
    expect(css).toContain('@utility text-h1 {');
    expect(css).toContain('@utility text-price-pdp {');
    expect(css).toContain('--radius-pill: 999px;');
  });
});
