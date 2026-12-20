import { redirect } from 'next/navigation';
import { requireAdmin } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';
import { finishGoogleConnect } from '@/server/connectors/google/connection';

export const dynamic = 'force-dynamic';

/**
 * Where Google sends the owner back (S6.1). Only a signed-in owner can finish it, and the `state` must be one
 * this admin started in the last 15 minutes. The page the owner lands on shows the outcome.
 */
export async function GET(request: Request) {
  const admin = await requireAdmin({ area: 'integrations' });
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  let outcome = 'denied';
  if (code && !url.searchParams.get('error')) {
    const r = await finishGoogleConnect(admin.id, code, url.searchParams.get('state'));
    outcome = r.ok ? 'connected' : r.code;
    if (r.ok)
      await writeAudit({
        adminUserId: admin.id,
        action: 'integration.google.connect',
        entityType: 'IntegrationConnection',
      });
  }
  redirect(`/admin/integrations?google=${outcome}`);
}
