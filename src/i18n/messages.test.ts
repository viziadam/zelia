import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ROOT = new URL('../../messages/', import.meta.url);
const load = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(path, ROOT), 'utf8'));

function flatten(obj: Record<string, unknown>, prefix = ''): Record<string, string> {
  return Object.entries(obj).reduce<Record<string, string>>((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') Object.assign(acc, flatten(v as Record<string, unknown>, key));
    else acc[key] = String(v);
    return acc;
  }, {});
}
const placeholders = (s: string) =>
  [...s.matchAll(/\{(\w+)/g)]
    .map((m) => m[1])
    .sort()
    .join(',');

describe.each([
  { name: 'shop', locales: ['ro', 'hu', 'en'], base: 'ro' },
  { name: 'email', locales: ['ro', 'hu', 'en'], base: 'ro' },
])('$name messages', ({ name, locales, base }) => {
  const data = Object.fromEntries(locales.map((l) => [l, flatten(load(`${name}/${l}.json`))]));
  const baseKeys = Object.keys(data[base]!).sort();

  it.each(locales)('%s has exactly the same keys as the base locale', (l) => {
    expect(Object.keys(data[l]!).sort()).toEqual(baseKeys);
  });
  it.each(locales)('%s has no empty values and the same placeholders', (l) => {
    for (const k of baseKeys) {
      expect(data[l]![k], `${l}:${k}`).not.toBe('');
      expect(placeholders(data[l]![k]!), `${l}:${k} placeholders`).toBe(
        placeholders(data[base]![k]!),
      );
    }
  });
  it.each(locales)('%s uses comma-below ș/ț, never cedilla ş/ţ', (l) => {
    expect(JSON.stringify(data[l])).not.toMatch(/[ŞşŢţ]/);
  });
});
