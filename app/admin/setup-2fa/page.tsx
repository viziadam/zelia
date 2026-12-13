import { requireAdmin } from '@/server/admin-guard';
import { prisma } from '@/server/db';
import { getEnrolment } from '@/server/admin-2fa-actions';
import { SetupForm } from './setup-form';

export default async function Setup2faPage() {
  const me = await requireAdmin({ allowSetup: true });
  const admin = await prisma.adminUser.findUniqueOrThrow({
    where: { id: me.id },
    select: { totpEnabledAt: true },
  });
  // After a successful confirmation the action re-renders this page; keep the form mounted so it can show the recovery codes.
  const enrolment = admin.totpEnabledAt ? null : await getEnrolment(me.id, me.email);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6 py-12">
      <SetupForm qr={enrolment?.qr ?? null} secret={enrolment?.secret ?? null} />
    </main>
  );
}
