import { parseDailyLimit } from '@/domain/growth/email-campaign';
import { prisma } from '@/server/db';
import { writeAudit } from '@/server/audit';
import {
  getBrevo,
  getBrevoKey,
  getBrevoMode,
  saveBrevoKey,
  type BrevoMode,
} from '@/server/growth/brevo';
import { getDailyLimit, saveDailyLimit } from '@/server/growth/email-campaign';
import { ensureBrevoConnection, recordRun } from '@/server/suppliers/runs';

export type BrevoView = {
  mode: BrevoMode;
  keySet: boolean;
  dailyLimit: number;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
};

export async function getBrevoView(): Promise<BrevoView> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'BREVO' } });
  return {
    mode: await getBrevoMode(),
    keySet: (await getBrevoKey()) !== null,
    dailyLimit: await getDailyLimit(),
    lastTestAt: row?.lastTestAt?.toISOString() ?? null,
    lastTestOk: row?.lastTestOk ?? null,
  };
}

export async function saveBrevoFromAdmin(
  adminId: string,
  input: { apiKey: string; clear: boolean; dailyLimit: string },
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const limit = parseDailyLimit(input.dailyLimit);
  if (limit === null) return { ok: false, errors: { dailyLimit: 'invalid' } };
  const had = (await getBrevoKey()) !== null;
  if (!(await saveBrevoKey(input))) return { ok: false, errors: { apiKey: 'invalid' } };
  await saveDailyLimit(limit);
  // The audit trail says that the key changed, never what it is.
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.brevo.settings',
    entityType: 'IntegrationConnection',
    before: { set: had },
    after: { set: input.clear ? false : input.apiKey.trim() ? true : had, dailyLimit: limit },
  });
  return { ok: true };
}

export type TestBrevoResult =
  { ok: true } | { ok: false; code: 'not_connected' | 'auth' | 'network' };

/** A read-only request that proves the key works; the mock always passes. */
export async function testBrevo(): Promise<TestBrevoResult> {
  const brevo = await getBrevo();
  if (!brevo) return { ok: false, code: 'not_connected' };
  let result: TestBrevoResult = { ok: true };
  try {
    if (!(await brevo.ping())) result = { ok: false, code: 'auth' };
  } catch {
    result = { ok: false, code: 'network' };
  }
  await ensureBrevoConnection();
  await prisma.integrationConnection.update({
    where: { type: 'BREVO' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    connection: 'BREVO',
    job: 'brevo-test',
    ok: result.ok,
    error: result.ok ? null : result.code,
  });
  return result;
}
