import type { Prisma } from '@/generated/prisma/client';
import {
  DEFAULT_BATCH_DISCOUNT_PERCENT,
  DEFAULT_BUDGET_MICRO,
  parsePriceTable,
  parseRouteOverrides,
  usdToMicro,
  type AiRoute,
  type AiTask,
  type PriceTable,
} from '@/domain/growth/ai-cost';
import { prisma } from '@/server/db';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { ensureAnthropicConnection } from '@/server/suppliers/runs';
import { createAnthropicProvider } from './anthropic';
import { createMockProvider } from './mock';
import type { AiProvider } from './provider';

const SETTINGS_KEY = 'ai.settings';

/** Tests and development can use the mock (`AI_MOCK=1`); production never does. */
export const aiMockEnabled = (): boolean =>
  process.env.AI_MOCK === '1' && process.env.NODE_ENV !== 'production';

export type AiSettings = {
  budgetMicro: number;
  batchDiscountPercent: number;
  routes: Partial<Record<AiTask, Partial<AiRoute>>>;
  prices: PriceTable;
};

function envBudgetMicro(): number {
  const v = process.env.AI_MONTHLY_BUDGET_USD;
  return (v ? usdToMicro(v) : null) ?? DEFAULT_BUDGET_MICRO;
}

export async function getAiSettings(): Promise<AiSettings> {
  const row = await prisma.setting.findUnique({ where: { key: SETTINGS_KEY } });
  const v = (row?.value && typeof row.value === 'object' ? row.value : {}) as Record<
    string,
    unknown
  >;
  const budget =
    typeof v.budgetMicro === 'number' && Number.isInteger(v.budgetMicro) ? v.budgetMicro : null;
  const discount =
    typeof v.batchDiscountPercent === 'number' &&
    v.batchDiscountPercent >= 0 &&
    v.batchDiscountPercent <= 100
      ? Math.round(v.batchDiscountPercent)
      : DEFAULT_BATCH_DISCOUNT_PERCENT;
  return {
    budgetMicro: budget !== null && budget >= 0 ? budget : envBudgetMicro(),
    batchDiscountPercent: discount,
    routes: parseRouteOverrides(v.routes),
    prices: parsePriceTable(v.prices),
  };
}

/** Stores the validated settings (the caller has already parsed the form). */
export async function saveAiSettings(s: AiSettings): Promise<void> {
  const value = {
    budgetMicro: s.budgetMicro,
    batchDiscountPercent: s.batchDiscountPercent,
    routes: s.routes,
    prices: s.prices,
  } as unknown as Prisma.InputJsonValue;
  await prisma.setting.upsert({
    where: { key: SETTINGS_KEY },
    create: { key: SETTINGS_KEY, value },
    update: { value },
  });
}

type Secrets = { apiKey?: string };

function open(sealed: string | null | undefined): Secrets {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    return { apiKey: typeof raw.apiKey === 'string' && raw.apiKey ? raw.apiKey : undefined };
  } catch {
    return {};
  }
}

export type AnthropicKeySource = 'admin' | 'env' | null;

/** The Anthropic API key: the admin-entered one wins over the environment fallback. Never sent to the client. */
export async function getAnthropicKey(): Promise<{
  key: string | null;
  source: AnthropicKeySource;
}> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'ANTHROPIC' } });
  const stored = open(row?.encryptedCredentials).apiKey;
  if (stored) return { key: stored, source: 'admin' };
  const env = process.env.ANTHROPIC_API_KEY?.trim();
  return env ? { key: env, source: 'env' } : { key: null, source: null };
}

/** Stores the key (an empty value keeps the stored one; `clear` removes it). False for an unusable key. */
export async function saveAnthropicKey(input: {
  apiKey: string;
  clear: boolean;
}): Promise<boolean> {
  const key = input.apiKey.trim();
  if (!input.clear && !key) return true;
  if (!input.clear && (key.length < 20 || key.length > 300 || /\s/.test(key))) return false;
  await ensureAnthropicConnection();
  await prisma.integrationConnection.update({
    where: { type: 'ANTHROPIC' },
    data: {
      encryptedCredentials: input.clear ? null : encryptSecret(JSON.stringify({ apiKey: key })),
      enabled: true,
      lastTestAt: null,
      lastTestOk: null,
    },
  });
  return true;
}

export type AiMode = 'live' | 'mock' | 'not_connected';

let mockProvider: ReturnType<typeof createMockProvider> | null = null;
/** One mock per process, so the simulated prompt cache behaves like the real one between calls. */
export function sharedMockProvider(): ReturnType<typeof createMockProvider> {
  return (mockProvider ??= createMockProvider());
}
/** Test hook. */
export function resetSharedMockProvider(): void {
  mockProvider = null;
}

/** The provider to use, or null while nothing is connected ("nincs bekötve"): no key means no AI call. */
export async function getAiProvider(): Promise<AiProvider | null> {
  if (aiMockEnabled()) return sharedMockProvider();
  const { key } = await getAnthropicKey();
  return key ? createAnthropicProvider({ apiKey: key }) : null;
}

export async function getAiMode(): Promise<AiMode> {
  if (aiMockEnabled()) return 'mock';
  return (await getAnthropicKey()).key ? 'live' : 'not_connected';
}
