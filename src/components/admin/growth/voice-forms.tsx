'use client';

import { useAdminT } from '@/admin/i18n-client';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  textarea,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Input } from '@/components/ui';
import {
  CHANNELS,
  VOICE_LOCALES,
  type BrandVoice,
  type GlossaryRow,
  type VoiceLocale,
} from '@/domain/growth/brand-voice';
import { saveBrandVoiceAction, saveGlossaryAction } from '@/server/admin/voice-actions';

const lines = (l: string[]) => l.join('\n');

function Area({
  name,
  label,
  hint,
  defaultValue,
  rows = 4,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultValue: string;
  rows?: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-body-sm font-medium">
        {label}
      </label>
      <textarea
        id={name}
        name={name}
        rows={rows}
        defaultValue={defaultValue}
        className={textarea}
      />
      {hint ? <p className="text-caption text-text-muted">{hint}</p> : null}
    </div>
  );
}

export function VoiceForm({ voice }: { voice: BrandVoice }) {
  const t = useAdminT();
  const form = useSettingsForm(saveBrandVoiceAction);
  const l = voice.locale;
  return (
    <form onSubmit={form.onSubmit} data-testid={`voice-form-${l}`} className="flex flex-col gap-4">
      <FormStatus message={form.message} />
      <input type="hidden" name="locale" value={l} />
      <SettingsCard
        title={t('voice.language', { language: t(`voice.languages.${l}`) })}
        hint={t('voice.languageHint')}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('voice.tone')}
            name="tone"
            defaultValue={voice.tone}
            error={form.err('tone')}
          />
          <Input
            label={t('voice.address')}
            name="addressForm"
            defaultValue={voice.addressForm}
            hint={t('voice.addressHint')}
            error={form.err('addressForm')}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Area name="doList" label={t('voice.doList')} defaultValue={lines(voice.doList)} />
          <Area name="dontList" label={t('voice.dontList')} defaultValue={lines(voice.dontList)} />
          <Area
            name="bannedPhrases"
            label={t('voice.banned')}
            hint={t('voice.bannedHint')}
            defaultValue={lines(voice.bannedPhrases)}
          />
          <Area
            name="aiCliches"
            label={t('voice.cliches')}
            hint={t('voice.clichesHint')}
            defaultValue={lines(voice.aiCliches)}
          />
        </div>
        <details className="rounded-md border border-border-subtle p-3">
          <summary className="cursor-pointer text-body-sm font-medium">
            {t('voice.examples')}
          </summary>
          <p className="mt-2 text-caption text-text-muted">{t('voice.examplesHint')}</p>
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {CHANNELS.map((ch) => (
              <Area
                key={ch}
                name={`examples.${ch}`}
                label={t(`voice.channel.${ch}`)}
                rows={3}
                defaultValue={lines(voice.examples[ch] ?? [])}
              />
            ))}
          </div>
        </details>
        <div>
          <SaveButton pending={form.pending} />
        </div>
      </SettingsCard>
    </form>
  );
}

export function GlossaryForm({ rows }: { rows: GlossaryRow[] }) {
  const t = useAdminT();
  const form = useSettingsForm(saveGlossaryAction);
  // Three empty rows at the end make room for new terms.
  const all: (GlossaryRow | null)[] = [...rows, null, null, null];
  return (
    <form onSubmit={form.onSubmit} data-testid="glossary-form" className="flex flex-col gap-4">
      <FormStatus message={form.message} />
      <SettingsCard title={t('voice.glossary')} hint={t('voice.glossaryHint')}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-body-sm">
            <thead className="text-caption text-text-muted">
              <tr>
                {VOICE_LOCALES.map((l: VoiceLocale) => (
                  <th key={l} className="px-2 py-1.5 font-normal">
                    {t(`voice.languages.${l}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all.map((row, i) => (
                <tr key={i} className="border-t border-border-subtle">
                  {VOICE_LOCALES.map((l) => (
                    <td key={l} className="px-2 py-1.5">
                      <Input
                        hideLabel
                        label={`${t(`voice.languages.${l}`)} ${i + 1}`}
                        name={`g.${i}.${l}`}
                        defaultValue={row?.[l] ?? ''}
                        error={form.err(`g.${i}.${l}`)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div>
          <SaveButton pending={form.pending} />
        </div>
      </SettingsCard>
    </form>
  );
}
