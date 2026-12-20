import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { DigestControls } from '@/components/admin/growth/digest-controls';
import { canAccess } from '@/domain/admin-permissions';
import { describeAnomaly } from '@/domain/growth/digest-email';
import { buildDigest, getDigestLast, getDigestSettings } from '@/server/growth/digest';
import { requireAdmin } from '@/server/admin-guard';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';

export default async function DigestPage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  // The e-mail itself is always Hungarian; the findings on this page follow the admin's language.
  const { mail, anomalies } = await buildDigest();
  const settings = await getDigestSettings();
  const last = await getDigestLast();
  const isOwner = canAccess(me.role, 'settings');
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth" className="text-body-sm underline">
          ← {t('growth.title')}
        </Link>
        <h1 className="text-h3">{t('digest.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('digest.intro')}</p>
      </div>

      <section aria-labelledby="d-findings" className={card}>
        <h2 id="d-findings" className="text-h5">
          {t('digest.findingsTitle')}
        </h2>
        {anomalies.length ? (
          <ul className="flex flex-col gap-2 text-body-sm" data-testid="digest-findings">
            {anomalies.map((a, i) => (
              <li key={i} data-severity={a.severity}>
                <strong className={a.severity === 'critical' ? 'text-accent-clay-text' : ''}>
                  {t(`digest.severity.${a.severity}`)}
                </strong>{' '}
                {describeAnomaly(a, t)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-text-muted" data-testid="digest-quiet">
            {t('digest.noAnomalies')}
          </p>
        )}
      </section>

      {isOwner ? <DigestControls enabled={settings.enabled} /> : null}
      <p className="text-caption text-text-muted" data-testid="digest-last">
        {last
          ? last.ok
            ? t('digest.lastOk', { day: last.day, count: last.findings })
            : t('digest.lastFailed', {
                day: last.day,
                reason: t(`digest.reason.${last.error ?? 'error'}`),
              })
          : t('digest.neverSent')}
      </p>

      <section aria-labelledby="d-preview" className={card}>
        <h2 id="d-preview" className="text-h5">
          {t('digest.previewTitle')}
        </h2>
        <p className="text-body-sm" data-testid="digest-subject">
          {mail.subject}
        </p>
        <iframe
          title={t('digest.previewTitle')}
          sandbox=""
          srcDoc={mail.html}
          className="h-[40rem] w-full rounded-md border border-border-subtle bg-surface"
          data-testid="digest-preview"
        />
      </section>
    </div>
  );
}
