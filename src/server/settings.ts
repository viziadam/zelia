import { cache } from 'react';
import { prisma } from '@/server/db';

/** Plain (non-encrypted) settings by key; missing keys are simply absent. One query per request. */
export const getSettings = cache(
  async (keys: readonly string[]): Promise<Record<string, unknown>> => {
    const rows = await prisma.setting.findMany({
      where: { key: { in: [...keys] }, encrypted: false },
    });
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  },
);

export const asString = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : fallback;
export const asInt = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isInteger(v) ? v : fallback;
