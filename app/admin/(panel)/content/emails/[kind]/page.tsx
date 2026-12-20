import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { MessageEditor } from '@/components/admin/content/message-editor';
import { isEmailTemplateKind } from '@/domain/content';
import { requireAdmin } from '@/server/admin-guard';
import { getEmailTemplateRows } from '@/server/admin/content';

export default async function EditEmailPage({ params }: { params: Promise<{ kind: string }> }) {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const { kind } = await params;
  if (!isEmailTemplateKind(kind)) notFound();
  const rows = await getEmailTemplateRows(kind);
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/content/emails" className="text-primary underline underline-offset-2">
            {t('content.hub.emails.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t(`content.emailKind.${kind}`)}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('content.emails.editHint')}</p>
      </header>
      <MessageEditor app="email" rows={rows} emailKind={kind} />
    </div>
  );
}
