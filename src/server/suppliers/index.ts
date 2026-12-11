import { readSupplierConfig, type SupplierConfig } from '@/domain/supplier';
import { readShoprenterConfig } from '@/domain/shoprenter';
import { readFeedConfig, type FeedConfig } from '@/domain/supplier-feed';
import { prisma } from '@/server/db';
import type { SupplierAdapter } from './adapter';
import { createEmailAdapter } from './email';
import { createFeedAdapter } from './feed';
import { openSupplierSecrets, type FeedCredentials } from './secrets';
import { createShoprenterAdapter, type ShoprenterSetup } from './shoprenter';
import { createManualAdapter } from './manual';

export type { SupplierAdapter } from './adapter';

export async function getSupplierConfig(): Promise<SupplierConfig> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  return readSupplierConfig(row);
}

/** The feed settings and the decrypted address; the address never leaves the server. */
export async function getFeedSetup(): Promise<{
  config: FeedConfig;
  creds: FeedCredentials | null;
}> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  const raw = ((row?.config ?? {}) as Record<string, unknown>).feed;
  return {
    config: readFeedConfig(raw),
    creds: openSupplierSecrets(row?.encryptedCredentials).feed ?? null,
  };
}

/** Production never talks to anything but the real Shoprenter addresses (the test base address is dropped). */
export async function getShoprenterSetup(): Promise<ShoprenterSetup> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  const raw = ((row?.config ?? {}) as Record<string, unknown>).shoprenter;
  const config = readShoprenterConfig(raw);
  if (process.env.NODE_ENV === 'production') config.testBaseUrl = '';
  return { config, creds: openSupplierSecrets(row?.encryptedCredentials).shoprenter ?? null };
}

export function createSupplierAdapter(
  config: SupplierConfig,
  setup?: {
    feed?: { config: FeedConfig; creds: FeedCredentials | null };
    shoprenter?: ShoprenterSetup;
  },
): SupplierAdapter {
  if (config.adapterId === 'email') return createEmailAdapter({ email: config.email });
  if (config.adapterId === 'feed')
    return createFeedAdapter(setup?.feed ?? { config: readFeedConfig(null), creds: null });
  if (config.adapterId === 'shoprenter')
    return createShoprenterAdapter(
      setup?.shoprenter ?? { config: readShoprenterConfig(null), creds: null },
    );
  return createManualAdapter();
}

/** The active adapter and its settings (manual until the owner picks another mode). */
export async function getSupplierAdapter(): Promise<{
  adapter: SupplierAdapter;
  config: SupplierConfig;
}> {
  const config = await getSupplierConfig();
  const setup = {
    feed: config.adapterId === 'feed' ? await getFeedSetup() : undefined,
    shoprenter: config.adapterId === 'shoprenter' ? await getShoprenterSetup() : undefined,
  };
  return { adapter: createSupplierAdapter(config, setup), config };
}
