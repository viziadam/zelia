import { readSupplierConfig, type SupplierConfig } from '@/domain/supplier';
import { readFeedConfig, type FeedConfig } from '@/domain/supplier-feed';
import { prisma } from '@/server/db';
import type { SupplierAdapter } from './adapter';
import { createEmailAdapter } from './email';
import { createFeedAdapter, openFeedCredentials, type FeedCredentials } from './feed';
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
  return { config: readFeedConfig(raw), creds: openFeedCredentials(row?.encryptedCredentials) };
}

export function createSupplierAdapter(
  config: SupplierConfig,
  feed?: { config: FeedConfig; creds: FeedCredentials | null },
): SupplierAdapter {
  if (config.adapterId === 'email') return createEmailAdapter({ email: config.email });
  if (config.adapterId === 'feed')
    return createFeedAdapter(feed ?? { config: readFeedConfig(null), creds: null });
  return createManualAdapter();
}

/** The active adapter and its settings (manual until the owner picks another mode). */
export async function getSupplierAdapter(): Promise<{
  adapter: SupplierAdapter;
  config: SupplierConfig;
}> {
  const config = await getSupplierConfig();
  const feed = config.adapterId === 'feed' ? await getFeedSetup() : undefined;
  return { adapter: createSupplierAdapter(config, feed), config };
}
