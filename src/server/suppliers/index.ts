import { readSupplierConfig, type SupplierConfig } from '@/domain/supplier';
import { prisma } from '@/server/db';
import type { SupplierAdapter } from './adapter';
import { createEmailAdapter } from './email';
import { createManualAdapter } from './manual';

export type { SupplierAdapter } from './adapter';

export async function getSupplierConfig(): Promise<SupplierConfig> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  return readSupplierConfig(row);
}

export function createSupplierAdapter(config: SupplierConfig): SupplierAdapter {
  return config.adapterId === 'email'
    ? createEmailAdapter({ email: config.email })
    : createManualAdapter();
}

/** The active adapter and its settings (manual until the owner picks another mode). */
export async function getSupplierAdapter(): Promise<{
  adapter: SupplierAdapter;
  config: SupplierConfig;
}> {
  const config = await getSupplierConfig();
  return { adapter: createSupplierAdapter(config), config };
}
