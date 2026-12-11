import { describe, expect, it } from 'vitest';
import en from '../../messages/admin/en.json';
import hu from '../../messages/admin/hu.json';

const keys = (o: unknown, prefix = ''): string[] =>
  Object.entries(o as Record<string, unknown>).flatMap(([k, v]) =>
    typeof v === 'string' ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`),
  );

describe('admin messages', () => {
  it('hu and en have identical keys', () => {
    expect(keys(en).sort()).toEqual(keys(hu).sort());
  });
  it('has no empty strings', () => {
    const all = (o: unknown): string[] =>
      Object.values(o as Record<string, unknown>).flatMap((v) =>
        typeof v === 'string' ? [v] : all(v),
      );
    expect(all(hu).filter((s) => !s.trim())).toEqual([]);
    expect(all(en).filter((s) => !s.trim())).toEqual([]);
  });
});
