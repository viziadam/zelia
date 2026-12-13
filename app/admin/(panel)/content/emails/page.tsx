import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { requireAdmin } from '@/server/admin-guard';
import { listEmailTemplates } from '@/server/admin/content';

export default async function EmailTemplatesPage() {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const templates = await listEmailTemplates();
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <p className="text-body-sm">
          <Link href="/admin/content" className="text-primary underline underline-offset-2">
            {t('content.title')}
          </Link>
        </p>
        <h1 className="text-h3">{t('content.hub.emails.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('content.emails.intro')}</p>
      </header>
      <div className="overflow-x-auto rounded-lg border border-border-subtle bg-surface">
        <table className="w-full min-w-[34rem] text-left text-body-sm" data-testid="emails-table">
          <thead className="bg-surface-sand text-caption text-text-muted uppercase">
            <tr>
              <th scope="col" className="px-4 py-2.5">
                {t('content.emails.email')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('content.emails.subject')} (RO)
              </th>
              <th scope="col" className="px-4 py-2.5">
                {t('content.messages.modified')}
              </th>
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">{t('content.pages.edit')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {templates.map((e) => (
              <tr
                key={e.kind}
                className="border-t border-border-subtle"
                data-testid={`email-${e.kind}`}
              >
                <th scope="row" className="px-4 py-2.5 font-medium">
                  {t(`content.emailKind.${e.kind}`)}
                </th>
                <td className="px-4 py-2.5 text-text-muted">{e.subject.ro}</td>
                <td className="px-4 py-2.5">{e.overridden}</td>
                <td className="px-4 py-2.5 text-right">
                  <Link
                    href={`/admin/content/emails/${e.kind}`}
                    className="text-primary underline underline-offset-2"
                  >
                    {t('content.pages.edit')}
                    <span className="sr-only"> {t(`content.emailKind.${e.kind}`)}</span>
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
