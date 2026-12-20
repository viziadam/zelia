import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { DraftReview } from '@/components/admin/translations/translation-controls';
import { canAccess } from '@/domain/admin-permissions';
import { requireAdmin } from '@/server/admin-guard';
import { liveTranslatorDeps, type DraftRow } from '@/server/ai/translation-drafts';
import { prisma } from '@/server/db';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';

export default async function TranslationDraftsPage() {
  const me = await requireAdmin({ area: 'content' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const canDecide = canAccess(me.role, 'settings');
  const { store } = await liveTranslatorDeps();
  const open = await store.list(['ready'], 100);
  const waiting = await store.list(['pending'], 200);
  const failed = await store.list(['failed'], 20);
  const decided = await store.list(['approved', 'rejected'], 10);

  const products = await prisma.product.findMany({
    where: { id: { in: [...open, ...waiting, ...failed, ...decided].map((d) => d.entityId) } },
    select: { id: true, sku: true },
  });
  const sku = new Map(products.map((p) => [p.id, p.sku]));
  const label = (d: DraftRow) =>
    `${d.source.name ?? ''} (${sku.get(d.entityId) ?? d.entityId}) → ${d.locale.toUpperCase()}`;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <Link href="/admin/translations" className="text-body-sm underline">
          {t('translations.ai.back')}
        </Link>
        <h1 className="text-h3">{t('translations.ai.draftsTitle')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('translations.ai.draftsIntro')}</p>
        {canDecide ? null : (
          <p className="text-caption text-text-muted">{t('translations.ai.ownerOnly')}</p>
        )}
        {waiting.length > 0 ? (
          <p className="text-body-sm" data-testid="drafts-waiting">
            {t('translations.ai.waiting', { count: waiting.length })}
          </p>
        ) : null}
      </header>

      {open.length === 0 ? (
        <p className="text-body-sm text-text-muted" data-testid="drafts-empty">
          {t('translations.ai.noReady')}
        </p>
      ) : (
        open.map((d) => (
          <section
            key={d.id}
            className={card}
            data-testid="translation-draft"
            data-draft-id={d.id}
            aria-label={label(d)}
          >
            <h2 className="text-h5">{label(d)}</h2>
            {d.issues.length > 0 ? (
              <ul className="text-body-sm text-accent-clay-text" data-testid="draft-issues">
                {d.issues.map((i, n) => (
                  <li
                    key={n}
                  >{`${t(`translations.ai.issue.${i.code}`)}${i.detail ? `: ${i.detail}` : ''}`}</li>
                ))}
              </ul>
            ) : null}
            <div className="grid gap-4 lg:grid-cols-2">
              <div className="flex flex-col gap-2 rounded-md bg-surface-sand p-3 text-body-sm">
                <h3 className="text-caption font-medium text-text-muted uppercase">
                  {t('translations.ai.source', { locale: d.sourceLocale.toUpperCase() })}
                </h3>
                <p className="font-medium">{d.source.name}</p>
                {d.source.descriptionShort ? <p>{d.source.descriptionShort}</p> : null}
                {d.source.descriptionLong ? (
                  <pre className="font-sans text-caption whitespace-pre-wrap">
                    {d.source.descriptionLong}
                  </pre>
                ) : null}
              </div>
              <DraftReview
                id={d.id}
                name={d.name ?? ''}
                descriptionShort={d.descriptionShort}
                descriptionLong={d.descriptionLong}
                hasShort={d.source.descriptionShort !== null}
                hasLong={d.source.descriptionLong !== null}
                canDecide={canDecide}
              />
            </div>
          </section>
        ))
      )}

      {failed.length > 0 ? (
        <section className={card} aria-label={t('translations.ai.failed')}>
          <h2 className="text-h5">{t('translations.ai.failed')}</h2>
          <ul className="text-body-sm" data-testid="drafts-failed">
            {failed.map((d) => (
              <li key={d.id}>{`${label(d)}: ${d.error ?? ''}`}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {decided.length > 0 ? (
        <section className={card} aria-label={t('translations.ai.decided')}>
          <h2 className="text-h5">{t('translations.ai.decided')}</h2>
          <ul className="text-body-sm">
            {decided.map((d) => (
              <li key={d.id}>{`${label(d)}: ${t(`translations.ai.status.${d.status}`)}`}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
