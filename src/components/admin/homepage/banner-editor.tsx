'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { L3Field } from '@/components/admin/homepage/l3-field';
import { LinkSelect, type CategoryOpt } from '@/components/admin/homepage/block-editor';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Checkbox, Input } from '@/components/ui';
import { buttonClasses } from '@/components/ui/button';
import type { BannerFormInput } from '@/domain/banner-form';
import type { Loc } from '@/domain/home-block-form';
import { saveBannerAction } from '@/server/admin/homepage-actions';

const TEXT_FIELDS = [
  ['eyebrow', 40, false],
  ['title', 100, false],
  ['text', 240, true],
  ['ctaLabel', 40, false],
  ['imageAlt', 120, false],
] as const;

export function BannerEditor({
  blockId,
  bannerId,
  initial,
  imageUrl,
  categories,
}: {
  blockId: string;
  bannerId: string | null;
  initial: BannerFormInput;
  imageUrl: string | null;
  categories: CategoryOpt[];
}) {
  const t = useAdminT();
  const { onSubmit, pending, message, err } = useSettingsForm(saveBannerAction);
  const [form, setForm] = useState<BannerFormInput>(initial);
  const [removeImage, setRemoveImage] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">
          {bannerId ? t('homepage.banner.edit') : t('homepage.banner.new')}
        </h1>
        <Link
          href={`/admin/homepage/${blockId}`}
          className={buttonClasses({ variant: 'secondary' })}
        >
          {t('homepage.back')}
        </Link>
      </div>
      <form
        onSubmit={onSubmit}
        className="flex flex-col gap-4"
        aria-label={t('homepage.banner.form')}
        encType="multipart/form-data"
      >
        <FormStatus message={message} />
        <input type="hidden" name="blockId" value={blockId} />
        {bannerId ? <input type="hidden" name="id" value={bannerId} /> : null}
        <input type="hidden" name="payload" value={JSON.stringify(form)} />
        <SettingsCard title={t('homepage.content')} hint={t('homepage.banner.hint')}>
          {TEXT_FIELDS.map(([key, max, multiline]) => (
            <L3Field
              key={key}
              label={t(`homepage.banner.field.${key}`)}
              value={form[key]}
              onChange={(v) => setForm((f) => ({ ...f, [key]: v }))}
              error={(l: Loc) => err(`${key}.${l}`)}
              multiline={multiline}
              max={max}
            />
          ))}
          <LinkSelect
            label={t('homepage.banner.field.linkTo')}
            value={form.linkTo}
            onChange={(v) => setForm((f) => ({ ...f, linkTo: v }))}
            categories={categories}
            error={err('linkTo')}
          />
        </SettingsCard>
        <SettingsCard title={t('homepage.banner.image')} hint={t('homepage.banner.imageHint')}>
          {imageUrl && !removeImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="" className="h-32 w-auto max-w-full rounded object-cover" />
          ) : null}
          <label className="flex flex-col gap-1.5 text-body-sm">
            <span className="font-medium">{t('homepage.banner.upload')}</span>
            <input type="file" name="image" accept="image/jpeg,image/png,image/webp" />
            {err('image') ? <span className="text-caption text-error">{err('image')}</span> : null}
          </label>
          {imageUrl ? (
            <Checkbox
              name="removeImage"
              label={t('homepage.banner.removeImage')}
              checked={removeImage}
              onChange={(e) => setRemoveImage(e.target.checked)}
            />
          ) : null}
        </SettingsCard>
        <SettingsCard title={t('homepage.visibility')} hint={t('homepage.visibilityHint')}>
          <Checkbox
            label={t('homepage.enabled')}
            checked={form.enabled}
            onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}
          />
          <div className="grid gap-3 md:grid-cols-2">
            <Input
              label={t('homepage.startsAt')}
              type="datetime-local"
              value={form.startsAt}
              onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
              error={err('startsAt')}
            />
            <Input
              label={t('homepage.endsAt')}
              type="datetime-local"
              value={form.endsAt}
              onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))}
              error={err('endsAt')}
            />
          </div>
        </SettingsCard>
        <SaveButton pending={pending} />
      </form>
    </div>
  );
}
