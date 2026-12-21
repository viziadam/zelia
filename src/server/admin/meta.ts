import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { getMeta, getMetaConfig, getMetaMode, saveMeta, type MetaMode } from '@/server/growth/meta';
import { ensureMetaConnection, recordRun } from '@/server/suppliers/runs';

export type MetaView = {
  mode: MetaMode;
  tokenSet: boolean;
  pageId: string;
  igUserId: string;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
};

export async function getMetaView(): Promise<MetaView> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'META' } });
  const c = await getMetaConfig();
  return {
    mode: await getMetaMode(),
    tokenSet: c.tokenSet,
    pageId: c.pageId,
    igUserId: c.igUserId,
    lastTestAt: row?.lastTestAt?.toISOString() ?? null,
    lastTestOk: row?.lastTestOk ?? null,
  };
}

export async function saveMetaFromAdmin(
  adminId: string,
  input: { accessToken: string; clear: boolean; pageId: string; igUserId: string },
): Promise<{ ok: true } | { ok: false; errors: Record<string, string> }> {
  const before = await getMetaConfig();
  const r = await saveMeta(input);
  if (!r.ok) return r;
  // The audit trail says that the token changed, never what it is.
  await writeAudit({
    adminUserId: adminId,
    action: 'integration.meta.settings',
    entityType: 'IntegrationConnection',
    before: { tokenSet: before.tokenSet, pageId: before.pageId, igUserId: before.igUserId },
    after: {
      tokenSet: input.clear ? false : input.accessToken.trim() ? true : before.tokenSet,
      pageId: input.pageId.trim(),
      igUserId: input.igUserId.trim(),
    },
  });
  return { ok: true };
}

export type TestMetaResult =
  { ok: true } | { ok: false; code: 'not_connected' | 'auth' | 'network' };

/** A read-only request that proves the token works for the page; the mock always passes. */
export async function testMeta(): Promise<TestMetaResult> {
  const meta = await getMeta();
  if (!meta) return { ok: false, code: 'not_connected' };
  let result: TestMetaResult = { ok: true };
  try {
    if (!(await meta.ping())) result = { ok: false, code: 'auth' };
  } catch {
    result = { ok: false, code: 'network' };
  }
  await ensureMetaConnection();
  await prisma.integrationConnection.update({
    where: { type: 'META' },
    data: { lastTestAt: new Date(), lastTestOk: result.ok },
  });
  await recordRun({
    connection: 'META',
    job: 'meta-test',
    ok: result.ok,
    error: result.ok ? null : result.code,
  });
  return result;
}
