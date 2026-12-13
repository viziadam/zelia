'use client';

import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { L3Field } from '@/components/admin/homepage/l3-field';
import {
  FormStatus,
  SaveButton,
  SettingsCard,
  useSettingsForm,
} from '@/components/admin/settings/form-kit';
import { Badge, Button, Checkbox, Input, Select } from '@/components/ui';
import { buttonClasses } from '@/components/ui/button';
import {
  BLOCK_FIELDS,
  MAX_USP_ITEMS,
  USP_ICONS,
  emptyL3,
  type BlockFormInput,
  type FieldDef,
  type L3Text,
  type Loc,
} from '@/domain/home-block-form';
import type { HomeBlockType } from '@/domain/home-blocks';
import {
  deleteBannerAction,
  moveBannerAction,
  saveBlockAction,
} from '@/server/admin/homepage-actions';

export type CategoryOpt = { key: string; name: string; depth: number };
export type BannerListRow = {
  id: string;
  title: string;
  imageUrl: string | null;
  status: 'active' | 'scheduled' | 'ended' | 'disabled';
};

const ROUTES = ['route:/promotions', 'route:/search', 'route:/cart'] as const;

/** Link target picker: none, a fixed page, or a category (optionally keeping a stored query string). */
export function LinkSelect({
  label,
  value,
  onChange,
  categories,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  categories: CategoryOpt[];
  error?: string;
}) {
  const t = useAdminT();
  const known = new Set<string>(['', ...ROUTES, ...categories.map((c) => `category:${c.key}`)]);
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)} error={error}>
      <option value="">{t('homepage.link.none')}</option>
      <optgroup label={t('homepage.link.pages')}>
        {ROUTES.map((r) => (
          <option key={r} value={r}>
            {t(`homepage.link.${r.slice('route:/'.length)}`)}
          </option>
        ))}
      </optgroup>
      <optgroup label={t('homepage.link.categories')}>
        {categories.map((c) => (
          <option key={c.key} value={`category:${c.key}`}>
            {`${'— '.repeat(c.depth)}${c.name}`}
          </option>
        ))}
      </optgroup>
      {known.has(value) ? null : <option value={value}>{value}</option>}
    </Select>
  );
}

export function BlockEditor({
  blockId,
  type,
  initial,
  categories,
  banners,
  saved,
}: {
  blockId: string;
  type: HomeBlockType;
  initial: BlockFormInput;
  categories: CategoryOpt[];
  banners: BannerListRow[];
  saved: boolean;
}) {
  const t = useAdminT();
  const router = useRouter();
  const { onSubmit, pending, message, err } = useSettingsForm(saveBlockAction);
  const [form, setForm] = useState<BlockFormInput>(initial);
  const [bannerPending, startBanner] = useTransition();
  const fields = BLOCK_FIELDS[type];

  const setL3 = (key: string, v: L3Text) => setForm((f) => ({ ...f, l3: { ...f.l3, [key]: v } }));
  const setConfig = (key: string, v: string) =>
    setForm((f) => ({ ...f, config: { ...f.config, [key]: v } }));
  const setItem = (i: number, patch: Partial<BlockFormInput['items'][number]>) =>
    setForm((f) => ({
      ...f,
      items: f.items.map((it, j) => (j === i ? { ...it, ...patch } : it)),
    }));

  const renderField = (f: FieldDef) => {
    const label = t(`homepage.field.${type}.${f.key}`);
    switch (f.kind) {
      case 'l3':
        return (
          <L3Field
            key={f.key}
            label={label}
            value={form.l3[f.key] ?? emptyL3()}
            onChange={(v) => setL3(f.key, v)}
            error={(l: Loc) => err(`l3.${f.key}.${l}`)}
            multiline={f.multiline}
            max={f.max}
          />
        );
      case 'link':
        return (
          <LinkSelect
            key={f.key}
            label={label}
            value={form.config[f.key] ?? ''}
            onChange={(v) => setConfig(f.key, v)}
            categories={categories}
            error={err(`config.${f.key}`)}
          />
        );
      case 'int':
        return (
          <Input
            key={f.key}
            label={label}
            type="number"
            inputMode="numeric"
            min={f.min}
            max={f.max}
            value={form.config[f.key] ?? ''}
            onChange={(e) => setConfig(f.key, e.target.value)}
            hint={t('homepage.range', { min: f.min, max: f.max })}
            error={err(`config.${f.key}`)}
            className="max-w-40"
          />
        );
      case 'datetime':
        return (
          <Input
            key={f.key}
            label={label}
            type="datetime-local"
            value={form.config[f.key] ?? ''}
            onChange={(e) => setConfig(f.key, e.target.value)}
            hint={t('homepage.countdownHint')}
            error={err(`config.${f.key}`)}
            className="max-w-64"
          />
        );
      case 'categories':
        return (
          <fieldset key={f.key} className="flex flex-col gap-2">
            <legend className="text-body-sm font-medium">{label}</legend>
            <p className="text-caption text-text-muted">{t('homepage.categoriesHint')}</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {categories.map((c) => (
                <Checkbox
                  key={c.key}
                  label={`${'— '.repeat(c.depth)}${c.name}`}
                  checked={form.categories.includes(c.key)}
                  onChange={(e) =>
                    setForm((fm) => ({
                      ...fm,
                      categories: e.target.checked
                        ? [...fm.categories, c.key]
                        : fm.categories.filter((k) => k !== c.key),
                    }))
                  }
                />
              ))}
            </div>
            {err('categories') ? (
              <p className="text-caption text-error">{err('categories')}</p>
            ) : null}
          </fieldset>
        );
      case 'items':
        return (
          <div key={f.key} className="flex flex-col gap-4">
            {err('items') ? <p className="text-caption text-error">{err('items')}</p> : null}
            {form.items.map((it, i) => (
              <div
                key={i}
                data-testid="usp-item"
                className="flex flex-col gap-3 rounded-md border border-border-subtle p-3"
              >
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <Select
                    label={t('homepage.usp.icon')}
                    value={it.icon}
                    onChange={(e) => setItem(i, { icon: e.target.value })}
                    className="min-w-40"
                  >
                    {USP_ICONS.map((ic) => (
                      <option key={ic} value={ic}>
                        {t(`homepage.usp.icons.${ic}`)}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`${t('homepage.usp.remove')} ${i + 1}`}
                    onClick={() =>
                      setForm((fm) => ({ ...fm, items: fm.items.filter((_, j) => j !== i) }))
                    }
                  >
                    <Trash2 aria-hidden className="size-4" />
                  </Button>
                </div>
                <L3Field
                  label={`${t('homepage.usp.title')} ${i + 1}`}
                  value={it.title}
                  onChange={(v) => setItem(i, { title: v })}
                  error={(l) => err(`items.${i}.title.${l}`)}
                  max={60}
                />
                <L3Field
                  label={`${t('homepage.usp.text')} ${i + 1}`}
                  value={it.text}
                  onChange={(v) => setItem(i, { text: v })}
                  error={(l) => err(`items.${i}.text.${l}`)}
                  max={80}
                />
              </div>
            ))}
            {form.items.length < MAX_USP_ITEMS ? (
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setForm((fm) => ({
                      ...fm,
                      items: [...fm.items, { icon: 'shield', title: emptyL3(), text: emptyL3() }],
                    }))
                  }
                >
                  <Plus aria-hidden className="size-4" /> {t('homepage.usp.add')}
                </Button>
              </div>
            ) : null}
          </div>
        );
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-h3">{t(`homepage.type.${type}`)}</h1>
        <Link href="/admin/homepage" className={buttonClasses({ variant: 'secondary' })}>
          {t('homepage.back')}
        </Link>
      </div>
      {saved ? (
        <p
          role="status"
          className="rounded-md bg-accent-pine-soft px-3 py-2 text-body-sm text-accent-pine"
        >
          {t('settings.saved')}
        </p>
      ) : null}
      <form
        onSubmit={onSubmit}
        noValidate
        className="flex flex-col gap-4"
        aria-label={t(`homepage.type.${type}`)}
      >
        <FormStatus message={message} />
        <input type="hidden" name="id" value={blockId} />
        <input type="hidden" name="payload" value={JSON.stringify(form)} />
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
        {fields.length > 0 ? (
          <SettingsCard title={t('homepage.content')} hint={t('homepage.contentHint')}>
            {fields.map(renderField)}
          </SettingsCard>
        ) : null}
        <SaveButton pending={pending} />
      </form>
      {type === 'hero' ? (
        <SettingsCard title={t('homepage.banners')} hint={t('homepage.bannersHint')}>
          {banners.length === 0 ? (
            <p className="text-body-sm text-text-muted">{t('homepage.bannersEmpty')}</p>
          ) : null}
          <ol className="flex flex-col gap-2" aria-label={t('homepage.banners')}>
            {banners.map((b, i) => (
              <li
                key={b.id}
                data-testid="banner-row"
                className="flex flex-wrap items-center gap-3 rounded-md border border-border-subtle p-2"
              >
                <div className="flex flex-col">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={bannerPending || i === 0}
                    aria-label={`${t('homepage.moveUp')}: ${b.title}`}
                    onClick={() =>
                      startBanner(async () => {
                        await moveBannerAction(b.id, 'up');
                        router.refresh();
                      })
                    }
                  >
                    <ArrowUp aria-hidden className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={bannerPending || i === banners.length - 1}
                    aria-label={`${t('homepage.moveDown')}: ${b.title}`}
                    onClick={() =>
                      startBanner(async () => {
                        await moveBannerAction(b.id, 'down');
                        router.refresh();
                      })
                    }
                  >
                    <ArrowDown aria-hidden className="size-4" />
                  </Button>
                </div>
                {b.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.imageUrl} alt="" className="h-12 w-20 rounded object-cover" />
                ) : (
                  <span className="grid h-12 w-20 place-items-center rounded bg-surface-sand text-caption text-text-muted">
                    {t('homepage.noImage')}
                  </span>
                )}
                <Link
                  href={`/admin/homepage/banners/${b.id}`}
                  className="min-w-0 flex-1 truncate font-medium underline-offset-2 hover:underline"
                >
                  {b.title}
                </Link>
                <Badge variant={b.status === 'active' ? 'info' : 'low-stock'}>
                  {t(`homepage.status.${b.status}`)}
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={bannerPending}
                  aria-label={`${t('homepage.delete')}: ${b.title}`}
                  onClick={() => {
                    if (!window.confirm(t('homepage.confirmDelete', { name: b.title }))) return;
                    startBanner(async () => {
                      await deleteBannerAction(b.id);
                      router.refresh();
                    });
                  }}
                >
                  <Trash2 aria-hidden className="size-4" />
                </Button>
              </li>
            ))}
          </ol>
          <div>
            <Link
              href={`/admin/homepage/banners/new?block=${blockId}`}
              className={buttonClasses({ variant: 'secondary' })}
            >
              {t('homepage.addBanner')}
            </Link>
          </div>
        </SettingsCard>
      ) : null}
    </div>
  );
}
