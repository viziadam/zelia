import { readInvoicingConfig, type InvoicingConfig } from '@/domain/invoicing';
import { prisma } from '@/server/db';
import type { InvoicingAdapter } from './adapter';
import { createBillingoAdapter } from './billingo';
import { createNoopAdapter } from './noop';
import { openInvoicingSecrets } from './secrets';
import { createSzamlazzAdapter } from './szamlazz';

export type { InvoicingAdapter } from './adapter';

/** The settings and the decrypted key. Production never talks to anything but the real provider addresses. */
export async function getInvoicingSetup(): Promise<{
  config: InvoicingConfig;
  apiKey: string | null;
  hasKey: boolean;
}> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'INVOICING' } });
  const config = readInvoicingConfig(row);
  if (process.env.NODE_ENV === 'production') config.testBaseUrl = '';
  const apiKey = openInvoicingSecrets(row?.encryptedCredentials).apiKey ?? null;
  return { config, apiKey, hasKey: !!apiKey };
}

export function createInvoicingAdapter(
  config: InvoicingConfig,
  apiKey: string | null,
): InvoicingAdapter {
  const baseUrl = config.testBaseUrl || undefined;
  if (config.adapterId === 'billingo')
    return createBillingoAdapter({
      apiKey,
      blockId: config.blockId,
      baseUrl,
    });
  if (config.adapterId === 'szamlazz')
    return createSzamlazzAdapter({
      apiKey,
      prefix: config.prefix,
      baseUrl,
    });
  return createNoopAdapter();
}

export async function getInvoicingAdapter(): Promise<{
  adapter: InvoicingAdapter;
  config: InvoicingConfig;
}> {
  const { config, apiKey } = await getInvoicingSetup();
  return { adapter: createInvoicingAdapter(config, apiKey), config };
}
