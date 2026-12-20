import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { requireAdmin } from '@/server/admin-guard';

const SECTIONS = [
  { key: 'pages', href: '/admin/content/pages' },
  { key: 'emails', href: '/admin/content/emails' },
  { key: 'texts', href: '/admin/content/texts' },
] as const;

export default async function ContentHubPage() {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-h3">{t('content.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('content.intro')}</p>
      </header>
      <ul className="grid gap-4 md:grid-cols-3">
        {SECTIONS.map((s) => (
          <li key={s.key}>
            <Link
              href={s.href}
              className="flex h-full flex-col gap-1 rounded-lg border border-border-subtle bg-surface p-5 hover:bg-surface-sand"
              data-testid={`content-card-${s.key}`}
            >
              <span className="text-h5">{t(`content.hub.${s.key}.title`)}</span>
              <span className="text-body-sm text-text-muted">{t(`content.hub.${s.key}.text`)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="text-body-sm">
        <Link href="/admin/translations" className="text-primary underline underline-offset-2">
          {t('content.hub.translationsLink')}
        </Link>
      </p>
    </div>
  );
}
