import Link from 'next/link';
import { createTranslator, loadAdminMessages } from '@/admin/i18n';
import { GlossaryForm, VoiceForm } from '@/components/admin/growth/voice-forms';
import { canAccess } from '@/domain/admin-permissions';
import { VOICE_LOCALES } from '@/domain/growth/brand-voice';
import { requireAdmin } from '@/server/admin-guard';
import { getAllBrandVoices, getGlossary } from '@/server/ai/brand-voice';
import { prisma } from '@/server/db';

const card = 'flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 md:p-6';

export default async function VoicePage() {
  const me = await requireAdmin({ area: 'growth' });
  const t = createTranslator(me.locale, await loadAdminMessages(me.locale));
  const isOwner = canAccess(me.role, 'settings');
  const voices = await getAllBrandVoices();
  const glossary = await getGlossary();
  const feedback = await prisma.editFeedback.findMany({ orderBy: { createdAt: 'desc' }, take: 10 });
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/admin/growth/ai" className="text-body-sm underline">
          ← {t('ai.title')}
        </Link>
        <h1 className="text-h3">{t('voice.title')}</h1>
        <p className="max-w-3xl text-body-sm text-text-muted">{t('voice.intro')}</p>
      </div>

      {isOwner ? (
        <>
          {VOICE_LOCALES.map((l) => (
            <VoiceForm key={l} voice={voices[l]} />
          ))}
          <GlossaryForm rows={glossary} />
        </>
      ) : (
        <p className="text-body-sm text-text-muted">{t('voice.ownerOnly')}</p>
      )}

      <section aria-labelledby="v-feedback" className={card}>
        <h2 id="v-feedback" className="text-h5">
          {t('voice.feedbackTitle')}
        </h2>
        <p className="text-body-sm text-text-muted">{t('voice.feedbackHint')}</p>
        {feedback.length ? (
          <ul className="flex flex-col gap-2 text-body-sm" data-testid="voice-feedback">
            {feedback.map((f) => (
              <li key={f.id}>
                <strong>
                  {t(`voice.channel.${f.channel}`)} · {f.locale.toUpperCase()}
                </strong>{' '}
                {f.after.slice(0, 200)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body-sm text-text-muted" data-testid="voice-feedback-empty">
            {t('voice.feedbackEmpty')}
          </p>
        )}
      </section>
    </div>
  );
}
