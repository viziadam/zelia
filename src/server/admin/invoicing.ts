import {
  validateInvoicingConfig,
  type InvoicingConfig,
  type InvoicingConfigInput,
} from '@/domain/invoicing';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { createInvoicingAdapter, getInvoicingSetup } from '@/server/invoicing';
import { sealInvoicingSecrets } from '@/server/invoicing/secrets';
import { ensureInvoicingConnection, recordRun } from '@/server/suppliers/runs';

export type InvoicingView = {
  config: InvoicingConfig;
  hasKey: boolean;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
};

export async function getInvoicingView(): Promise<InvoicingView> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'INVOICING' } });
  const { config, hasKey } = await getInvoicingSetup();
  return {
    config: { ...config, testBaseUrl: '' },
    hasKey,
    lastTestAt: row?.lastTestAt?.toISOString() ?? null,
    lastTestOk: row?.lastTestOk ?? null,
  };
}

export type InvoicingFormInput = InvoicingConfigInput & {
  /** Write-only: empty keeps the stored key. */
  apiKey: string;
  clearKey: boolean;
};

export async function saveInvoicingConnection(
  adminId: string,
  input: InvoicingFormInput,
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const stored = await getInvoicingSetup();
  const v = validateInvoicingConfig(input, { testBaseUrl: stored.config.testBaseUrl });
  if (!v.ok) return { ok: false, errors: v.errors as Record<string, string> };
  const apiKey = input.clearKey ? null : input.apiKey.trim() || stored.apiKey;
  const needsKey = v.data.adapterId !== 'noop';
  if (needsKey && !apiKey) {
    return { ok: false, errors: { apiKey: 'required' } };
  }
  await ensureInvoicingConnection();
  await prisma.integrationConnection.update({
    where: { type: 'INVOICING' },
    data: {
      adapterId: v.data.adapterId,
      enabled: true,
      config: { ...v.data },
      encryptedCredentials: apiKey && needsKey ? sealInvoicingSecrets({ apiKey }) : null,
    },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.invoicing.save',
    entityType: 'IntegrationConnection',
    before: { adapterId: stored.config.adapterId, hasKey: stored.hasKey },
    after: { ...v.data, testBaseUrl: undefined, hasKey: !!apiKey && needsKey },
  });
  return { ok: true };
}

export async function testInvoicingConnection(
  adminId: string,
): Promise<{ ok: boolean; detail: string }> {
  const { config, apiKey } = await getInvoicingSetup();
  const adapter = createInvoicingAdapter(config, apiKey);
  let result: { ok: boolean; detail: string };
  try {
    result = await adapter.testConnection();
  } catch (e) {
    result = { ok: false, detail: e instanceof Error ? e.message.slice(0, 80) : 'error' };
  }
  await ensureInvoicingConnection();
  await prisma.integrationConnection.update({
    where: { type: 'INVOICING' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    connection: 'INVOICING',
    job: 'test-connection',
    ok: result.ok,
    stats: { adapter: adapter.id, detail: result.detail },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.invoicing.test',
    entityType: 'IntegrationConnection',
    after: { adapter: adapter.id, ok: result.ok },
  });
  return result;
}
