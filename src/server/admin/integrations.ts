import {
  validateSupplierConfig,
  type SupplierConfig,
  type SupplierConfigInput,
} from '@/domain/supplier';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { createSupplierAdapter, getSupplierConfig } from '@/server/suppliers';
import { countFailedForwards } from '@/server/suppliers/forward';
import { ensureSupplierConnection, recordRun } from '@/server/suppliers/runs';

export type IntegrationsView = {
  supplier: SupplierConfig & {
    lastTestAt: string | null;
    lastTestOk: boolean | null;
  };
  failedForwards: number;
  runs: {
    id: string;
    job: string;
    status: 'RUNNING' | 'SUCCESS' | 'ERROR';
    at: string;
    stats: string;
    error: string | null;
  }[];
};

export async function getIntegrationsView(): Promise<IntegrationsView> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'SUPPLIER' } });
  const config = await getSupplierConfig();
  const runs = row
    ? await prisma.integrationRun.findMany({
        where: { connectionId: row.id },
        orderBy: { startedAt: 'desc' },
        take: 15,
      })
    : [];
  return {
    supplier: {
      ...config,
      lastTestAt: row?.lastTestAt?.toISOString() ?? null,
      lastTestOk: row?.lastTestOk ?? null,
    },
    failedForwards: await countFailedForwards(),
    runs: runs.map((r) => ({
      id: r.id,
      job: r.job,
      status: r.status,
      at: r.startedAt.toISOString(),
      stats: Object.entries((r.stats ?? {}) as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · '),
      error: r.error,
    })),
  };
}

export type SupplierSaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

export async function saveSupplierConnection(
  adminId: string,
  input: SupplierConfigInput,
): Promise<SupplierSaveResult> {
  const v = validateSupplierConfig(input);
  if (!v.ok) return { ok: false, errors: v.errors as Record<string, string> };
  const before = await getSupplierConfig();
  await ensureSupplierConnection();
  await prisma.integrationConnection.update({
    where: { type: 'SUPPLIER' },
    data: {
      adapterId: v.data.adapterId,
      enabled: true,
      config: { email: v.data.email, autoForward: v.data.autoForward },
    },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.supplier.save',
    entityType: 'IntegrationConnection',
    before,
    after: v.data,
  });
  return { ok: true };
}

export type TestResult = { ok: boolean; detail: string };

/** "Test connection": asks the active adapter whether it can work and records the outcome. */
export async function testSupplierConnection(adminId: string): Promise<TestResult> {
  const config = await getSupplierConfig();
  const adapter = createSupplierAdapter(config);
  let result: TestResult;
  try {
    result = await adapter.testConnection();
  } catch (e) {
    result = { ok: false, detail: e instanceof Error ? e.message.slice(0, 200) : 'error' };
  }
  await ensureSupplierConnection();
  await prisma.integrationConnection.update({
    where: { type: 'SUPPLIER' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    job: 'test-connection',
    ok: result.ok,
    stats: { adapter: adapter.id, detail: result.detail },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.supplier.test',
    entityType: 'IntegrationConnection',
    after: { adapter: adapter.id, ok: result.ok },
  });
  return result;
}
