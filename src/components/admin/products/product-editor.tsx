'use client';

import Link from 'next/link';
import { FormSeoSnippet } from '@/components/admin/seo/seo-snippet';
import { useId, useState, useTransition, type ReactNode } from 'react';
import { useAdminLocale, useAdminT } from '@/admin/i18n-client';
import { Button, Checkbox, Input, Select } from '@/components/ui';
import { buttonClasses } from '@/components/ui/button';
import {
  PRODUCT_LOCALES,
  STOCK_BEHAVIORS,
  type ProductFormErrors,
  type ProductFormInput,
  type ProductLocale,
  type TranslationInput,
} from '@/domain/product-form';
import { saveProductAction, type SaveProductState } from '@/server/admin/products-actions';
import { ImageManager, type ImageRow } from './image-manager';
import { MarginCalculator, type PricingConfig } from './margin-calculator';

export type EditorReferences = {
  categories: { id: string; label: string }[];
  attributes: {
    id: string;
    key: string;
    type: 'TEXT' | 'NUMBER' | 'SELECT' | 'COLOR';
    unit: string | null;
    names: Record<string, string>;
    options: { id: string; names: Record<string, string> }[];
  }[];
  suppliers: { id: string; name: string }[];
};

const TABS = [
  'basic',
  'description',
  'attributes',
  'images',
  'pricing',
  'stock',
  'seo',
  'supplier',
  'legal',
] as const;
type Tab = (typeof TABS)[number];

const TAB_OF_FIELD: [RegExp, Tab][] = [
  [/^(sku|manufacturerSku|brand|variantGroupCode|translations\.\w+\.(name|slug))$/, 'basic'],
  [/^translations\.\w+\.(descriptionShort|descriptionLong)$/, 'description'],
  [/^(attributes\..*|heightCm|widthCm|depthCm|weightKg|volumeL)$/, 'attributes'],
  [/^(price|compareAtPrice|marginPercentOverride|minMarginPercentOverride)$/, 'pricing'],
  [/^stockBuffer$/, 'stock'],
  [/^(translations\.\w+\.(seoTitle|seoDescription)|seoCanonical)$/, 'seo'],
  [/^(supplier\w*)$/, 'supplier'],
  [/^(gpsr\w+|packaging.*|translations\.\w+\.gpsrWarnings)$/, 'legal'],
];

const tabOfError = (key: string): Tab | null =>
  TAB_OF_FIELD.find(([re]) => re.test(key))?.[1] ?? null;

type Props = {
  productId: string | null;
  initial: ProductFormInput;
  images: ImageRow[];
  refs: EditorReferences;
  pricing: PricingConfig;
  supplierStock: { value: number; syncedAt: string | null } | null;
  justCreated: boolean;
  shopUrl: string | null;
};

export function ProductEditor({
  productId,
  initial,
  images,
  refs,
  pricing,
  supplierStock,
  justCreated,
  shopUrl,
}: Props) {
  const t = useAdminT();
  const locale = useAdminLocale();
  const [tab, setTab] = useState<Tab>('basic');
  const [pending, start] = useTransition();
  const [result, setResult] = useState<SaveProductState | null>(null);
  const [price, setPrice] = useState(initial.price);
  const [net, setNet] = useState(initial.supplierPriceNetHuf);
  const [gross, setGross] = useState(initial.supplierPriceGrossHuf);
  const [marginOverride, setMarginOverride] = useState(initial.marginPercentOverride);
  const [minMarginOverride, setMinMarginOverride] = useState(initial.minMarginPercentOverride);
  const [packaging, setPackaging] = useState(initial.packaging.map((p, i) => ({ ...p, key: i })));
  const [nextKey, setNextKey] = useState(initial.packaging.length);
  const [primaryCategory, setPrimaryCategory] = useState(initial.primaryCategoryId);
  const [checkedCategories, setCheckedCategories] = useState(new Set(initial.categoryIds));
  const tabsId = useId();

  const errors: ProductFormErrors = result && !result.ok ? result.errors : {};
  const failure = result && !result.ok ? result.failure : undefined;
  const errorTabs = new Set<Tab>();
  for (const key of Object.keys(errors)) {
    const tb = tabOfError(key);
    if (tb) errorTabs.add(tb);
  }
  if (failure === 'sku_taken') errorTabs.add('basic');
  if (failure === 'slug_taken') errorTabs.add('basic');

  const err = (key: string) => (errors[key] ? t(`products.error.${errors[key]}`) : undefined);
  const skuError = failure === 'sku_taken' ? t('products.error.sku_taken') : err('sku');
  const slugError = (l: ProductLocale) =>
    failure === 'slug_taken' && result && !result.ok && result.slugLocale === l
      ? t('products.error.slug_taken', { locale: t(`products.lang.${l}`) })
      : err(`translations.${l}.slug`);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const res = await saveProductAction(productId, fd);
      setResult(res ?? { ok: true });
      if (res && !res.ok) {
        const first = Object.keys(res.errors).map(tabOfError).find(Boolean);
        if (first) setTab(first);
        else if (res.failure === 'sku_taken' || res.failure === 'slug_taken') setTab('basic');
      }
    });
  }

  const panel = (id: Tab, children: ReactNode) => (
    <section
      id={`${tabsId}-${id}`}
      role="tabpanel"
      aria-labelledby={`${tabsId}-tab-${id}`}
      hidden={tab !== id}
      className="flex flex-col gap-5"
    >
      {children}
    </section>
  );

  const perLocale = (render: (l: ProductLocale) => ReactNode) => (
    <div className="flex flex-col gap-5">
      {PRODUCT_LOCALES.map((l) => (
        <fieldset
          key={l}
          className="flex flex-col gap-3 rounded-lg border border-border-subtle p-4"
        >
          <legend className="px-1 text-body-sm font-semibold">
            {l === 'ro' ? t('products.lang.roBase') : t(`products.lang.${l}`)}
          </legend>
          {l !== 'ro' ? (
            <p className="text-caption text-text-muted">{t('products.lang.optional')}</p>
          ) : null}
          {render(l)}
        </fieldset>
      ))}
    </div>
  );
  const tr = (l: ProductLocale, f: keyof TranslationInput) => initial.translations[l][f];
  const textarea = (name: string, label: string, value: string, rows: number, error?: string) => (
    <TextArea name={name} label={label} defaultValue={value} rows={rows} error={error} />
  );

  const attributeDefs = refs.attributes;
  const nameOf = (names: Record<string, string>, fallback: string) =>
    names[locale] ?? names.ro ?? fallback;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/products"
            className="text-body-sm text-text-muted underline-offset-2 hover:underline"
          >
            ← {t('products.editor.back')}
          </Link>
          <h1 className="text-h3">
            {productId ? t('products.editor.editTitle') : t('products.editor.newTitle')}
          </h1>
        </div>
        <div className="flex items-center gap-3">
          {shopUrl ? (
            <a
              href={shopUrl}
              target="_blank"
              rel="noreferrer"
              className={buttonClasses({ variant: 'secondary' })}
            >
              {t('products.editor.viewInShop')}
            </a>
          ) : null}
          <Button type="submit" loading={pending}>
            {pending ? t('products.editor.saving') : t('products.editor.save')}
          </Button>
        </div>
      </header>

      <div role="status" className="min-h-6 text-body-sm">
        {result?.ok ? (
          <p className="text-success">{t('products.editor.saved')}</p>
        ) : justCreated && !result ? (
          <p className="text-success">{t('products.editor.created')}</p>
        ) : null}
      </div>
      {result && !result.ok ? (
        <p
          role="alert"
          className="rounded-md border-l-4 border-error bg-accent-clay-soft px-3 py-2 text-body-sm text-error"
        >
          {failure && failure !== 'sku_taken' && failure !== 'slug_taken'
            ? t(`products.error.${failure}`)
            : t('products.editor.errorsSummary')}
        </p>
      ) : null}

      <div
        role="tablist"
        aria-label={t('products.editor.tabsLabel')}
        className="flex gap-1 overflow-x-auto border-b border-border-subtle"
      >
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`${tabsId}-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`${tabsId}-${id}`}
            onClick={() => setTab(id)}
            className={
              'h-11 shrink-0 border-b-2 px-4 text-body-sm font-medium transition-colors duration-fast ' +
              (tab === id
                ? 'border-primary text-text'
                : 'border-transparent text-text-muted hover:text-text') +
              (errorTabs.has(id) ? ' text-error' : '')
            }
          >
            {t(`products.editor.tab.${id}`)}
            {errorTabs.has(id) ? <span aria-hidden> ●</span> : null}
          </button>
        ))}
      </div>

      <div className="max-w-4xl">
        {panel(
          'basic',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="sku"
                label={t('products.field.sku')}
                defaultValue={initial.sku}
                error={skuError}
                required
              />
              <Input
                name="manufacturerSku"
                label={t('products.field.manufacturerSku')}
                defaultValue={initial.manufacturerSku}
                error={err('manufacturerSku')}
              />
              <Input
                name="brand"
                label={t('products.field.brand')}
                defaultValue={initial.brand}
                error={err('brand')}
                required
              />
              <Select
                name="status"
                label={t('products.field.status')}
                defaultValue={initial.status}
              >
                {(['DRAFT', 'ACTIVE', 'ARCHIVED'] as const).map((s) => (
                  <option key={s} value={s}>
                    {t(`products.status.${s}`)}
                  </option>
                ))}
              </Select>
              <Input
                name="variantGroupCode"
                label={t('products.field.variantGroup')}
                hint={t('products.field.variantGroupHint')}
                defaultValue={initial.variantGroupCode}
                error={err('variantGroupCode')}
              />
            </div>
            {perLocale((l) => (
              <>
                <Input
                  name={`tr.${l}.name`}
                  label={t('products.field.name')}
                  defaultValue={tr(l, 'name')}
                  error={err(`translations.${l}.name`)}
                  required={l === 'ro'}
                />
                <Input
                  name={`tr.${l}.slug`}
                  label={t('products.field.slug')}
                  hint={t('products.field.slugHint')}
                  defaultValue={tr(l, 'slug')}
                  error={slugError(l)}
                />
              </>
            ))}
            <fieldset className="flex flex-col gap-2 rounded-lg border border-border-subtle p-4">
              <legend className="px-1 text-body-sm font-semibold">
                {t('products.field.categories')}
              </legend>
              {refs.categories.length === 0 ? (
                <p className="text-body-sm text-text-muted">{t('products.field.noCategories')}</p>
              ) : (
                <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                  {refs.categories.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2">
                      <Checkbox
                        name="categoryIds"
                        value={c.id}
                        label={c.label}
                        checked={checkedCategories.has(c.id)}
                        onChange={(e) =>
                          setCheckedCategories((cur) => {
                            const next = new Set(cur);
                            if (e.target.checked) next.add(c.id);
                            else next.delete(c.id);
                            return next;
                          })
                        }
                      />
                      {checkedCategories.has(c.id) ? (
                        <label className="flex shrink-0 items-center gap-1 text-caption text-text-muted">
                          <input
                            type="radio"
                            name="primaryCategoryId"
                            value={c.id}
                            checked={
                              primaryCategory === c.id ||
                              (!primaryCategory && c.id === [...checkedCategories][0])
                            }
                            onChange={() => setPrimaryCategory(c.id)}
                            className="accent-primary"
                          />
                          {t('products.field.primaryCategory')}
                        </label>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </fieldset>
          </>,
        )}

        {panel(
          'description',
          perLocale((l) => (
            <>
              {textarea(
                `tr.${l}.descriptionShort`,
                t('products.field.descriptionShort'),
                tr(l, 'descriptionShort'),
                3,
                err(`translations.${l}.descriptionShort`),
              )}
              {textarea(
                `tr.${l}.descriptionLong`,
                t('products.field.descriptionLong'),
                tr(l, 'descriptionLong'),
                10,
                err(`translations.${l}.descriptionLong`),
              )}
            </>
          )),
        )}

        {panel(
          'attributes',
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Input
                name="heightCm"
                label={t('products.field.height')}
                inputMode="decimal"
                defaultValue={initial.heightCm}
                error={err('heightCm')}
              />
              <Input
                name="widthCm"
                label={t('products.field.width')}
                inputMode="decimal"
                defaultValue={initial.widthCm}
                error={err('widthCm')}
              />
              <Input
                name="depthCm"
                label={t('products.field.depth')}
                inputMode="decimal"
                defaultValue={initial.depthCm}
                error={err('depthCm')}
              />
              <Input
                name="weightKg"
                label={t('products.field.weight')}
                inputMode="decimal"
                defaultValue={initial.weightKg}
                error={err('weightKg')}
              />
              <Input
                name="volumeL"
                label={t('products.field.volume')}
                inputMode="decimal"
                defaultValue={initial.volumeL}
                error={err('volumeL')}
              />
            </div>
            {attributeDefs.length === 0 ? (
              <p className="text-body-sm text-text-muted">
                {t('products.field.attributeNoneText')}
              </p>
            ) : (
              attributeDefs.map((a) => {
                const value = initial.attributes[a.id];
                const label = nameOf(a.names, a.key);
                if (a.type === 'SELECT' || a.type === 'COLOR') {
                  return (
                    <fieldset
                      key={a.id}
                      className="flex flex-col gap-1 rounded-lg border border-border-subtle p-4"
                    >
                      <legend className="px-1 text-body-sm font-semibold">{label}</legend>
                      <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                        {a.options.map((o) => (
                          <li key={o.id}>
                            <Checkbox
                              name={`attr.${a.id}.opt`}
                              value={o.id}
                              label={nameOf(o.names, o.id)}
                              defaultChecked={value?.optionIds.includes(o.id) ?? false}
                            />
                          </li>
                        ))}
                      </ul>
                    </fieldset>
                  );
                }
                if (a.type === 'NUMBER') {
                  return (
                    <Input
                      key={a.id}
                      name={`attr.${a.id}.number`}
                      label={label}
                      hint={a.unit ? t('products.attr.unit', { unit: a.unit }) : undefined}
                      inputMode="decimal"
                      defaultValue={value?.number ?? ''}
                      error={err(`attributes.${a.id}`)}
                    />
                  );
                }
                return (
                  <Input
                    key={a.id}
                    name={`attr.${a.id}.text`}
                    label={label}
                    defaultValue={value?.text ?? ''}
                  />
                );
              })
            )}
          </>,
        )}

        {panel('images', <ImageManager productId={productId} images={images} />)}

        {panel(
          'pricing',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="price"
                label={t('products.field.price')}
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                error={err('price')}
                required
              />
              <Input
                name="compareAtPrice"
                label={t('products.field.compareAtPrice')}
                inputMode="decimal"
                defaultValue={initial.compareAtPrice}
                error={err('compareAtPrice')}
              />
              <Input
                name="marginPercentOverride"
                label={t('products.field.marginOverride')}
                inputMode="numeric"
                value={marginOverride}
                onChange={(e) => setMarginOverride(e.target.value)}
                error={err('marginPercentOverride')}
              />
              <Input
                name="minMarginPercentOverride"
                label={t('products.field.minMarginOverride')}
                inputMode="numeric"
                value={minMarginOverride}
                onChange={(e) => setMinMarginOverride(e.target.value)}
                error={err('minMarginPercentOverride')}
              />
            </div>
            <MarginCalculator
              pricing={pricing}
              price={price}
              net={net}
              gross={gross}
              marginOverride={marginOverride}
              minMarginOverride={minMarginOverride}
              onUsePrice={setPrice}
            />
          </>,
        )}

        {panel(
          'stock',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="stockBuffer"
                label={t('products.field.stockBuffer')}
                hint={t('products.field.stockBufferHint')}
                inputMode="numeric"
                defaultValue={initial.stockBuffer}
                error={err('stockBuffer')}
              />
              <Select
                name="outOfStockBehavior"
                label={t('products.field.outOfStock')}
                defaultValue={initial.outOfStockBehavior}
              >
                {STOCK_BEHAVIORS.map((b) => (
                  <option key={b} value={b}>
                    {t(`products.field.behavior.${b}`)}
                  </option>
                ))}
              </Select>
            </div>
            {supplierStock ? (
              <p className="text-body-sm">
                {t('products.field.supplierStock')}:{' '}
                <strong className="tabular-nums">{supplierStock.value}</strong>
                {' · '}
                {supplierStock.syncedAt
                  ? t('products.field.supplierSynced', {
                      date: new Intl.DateTimeFormat(locale, {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                        timeZone: 'Europe/Bucharest',
                      }).format(new Date(supplierStock.syncedAt)),
                    })
                  : t('products.stockNotSynced')}
              </p>
            ) : null}
          </>,
        )}

        {panel(
          'seo',
          <>
            {perLocale((l) => (
              <>
                <Input
                  name={`tr.${l}.seoTitle`}
                  label={t('products.field.seoTitle')}
                  defaultValue={tr(l, 'seoTitle')}
                  maxLength={120}
                />
                {textarea(
                  `tr.${l}.seoDescription`,
                  t('products.field.seoDescription'),
                  tr(l, 'seoDescription'),
                  3,
                )}
                <FormSeoSnippet
                  titleName={`tr.${l}.seoTitle`}
                  descriptionName={`tr.${l}.seoDescription`}
                  fallbackTitleName={`tr.${l}.name`}
                  fallbackDescriptionName={`tr.${l}.descriptionShort`}
                  url={`/${l === 'ro' ? '' : `${l}/`}p/${initial.translations[l].slug || '…'}`}
                />
              </>
            ))}
            <Input
              name="seoCanonical"
              label={t('products.field.seoCanonical')}
              hint={t('products.field.seoCanonicalHint')}
              defaultValue={initial.seoCanonical}
              error={err('seoCanonical')}
            />
          </>,
        )}

        {panel(
          'supplier',
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              name="supplierId"
              label={t('products.field.supplier')}
              defaultValue={initial.supplierId}
            >
              <option value="">{t('products.field.supplierNone')}</option>
              {refs.suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <Input
              name="supplierSku"
              label={t('products.field.supplierSku')}
              defaultValue={initial.supplierSku}
            />
            <Input
              name="supplierProductId"
              label={t('products.field.supplierProductId')}
              defaultValue={initial.supplierProductId}
            />
            <Input
              name="supplierUrl"
              label={t('products.field.supplierUrl')}
              defaultValue={initial.supplierUrl}
              error={err('supplierUrl')}
            />
            <Input
              name="supplierPriceNetHuf"
              label={t('products.field.supplierPriceNetHuf')}
              inputMode="numeric"
              value={net}
              onChange={(e) => setNet(e.target.value)}
              error={err('supplierPriceNetHuf')}
            />
            <Input
              name="supplierPriceGrossHuf"
              label={t('products.field.supplierPriceGrossHuf')}
              inputMode="numeric"
              value={gross}
              onChange={(e) => setGross(e.target.value)}
              error={err('supplierPriceGrossHuf')}
            />
          </div>,
        )}

        {panel(
          'legal',
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                name="gpsrManufacturerName"
                label={t('products.field.gpsrName')}
                defaultValue={initial.gpsrManufacturerName}
              />
              <Input
                name="gpsrManufacturerEmail"
                label={t('products.field.gpsrEmail')}
                type="email"
                defaultValue={initial.gpsrManufacturerEmail}
                error={err('gpsrManufacturerEmail')}
              />
            </div>
            <TextArea
              name="gpsrManufacturerAddress"
              label={t('products.field.gpsrAddress')}
              defaultValue={initial.gpsrManufacturerAddress}
              rows={2}
            />
            {perLocale((l) =>
              textarea(
                `tr.${l}.gpsrWarnings`,
                t('products.field.gpsrWarnings'),
                tr(l, 'gpsrWarnings'),
                3,
              ),
            )}
            <fieldset className="flex flex-col gap-3 rounded-lg border border-border-subtle p-4">
              <legend className="px-1 text-body-sm font-semibold">
                {t('products.field.packagingTitle')}
              </legend>
              {packaging.map((row, i) => (
                <div key={row.key} className="grid grid-cols-[1fr_8rem_auto] items-end gap-3">
                  <Input
                    name={`packaging.${i}.material`}
                    label={t('products.field.packagingMaterial')}
                    defaultValue={row.material}
                    error={err(`packaging.${i}.material`)}
                  />
                  <Input
                    name={`packaging.${i}.grams`}
                    label={t('products.field.packagingGrams')}
                    inputMode="numeric"
                    defaultValue={row.grams}
                    error={err(`packaging.${i}.grams`)}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setPackaging((cur) => cur.filter((r) => r.key !== row.key))}
                  >
                    {t('products.field.packagingRemove')}
                  </Button>
                </div>
              ))}
              <div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={packaging.length >= 10}
                  onClick={() => {
                    setPackaging((cur) => [...cur, { material: '', grams: '', key: nextKey }]);
                    setNextKey((k) => k + 1);
                  }}
                >
                  {t('products.field.packagingAdd')}
                </Button>
              </div>
            </fieldset>
          </>,
        )}
      </div>
    </form>
  );
}

function TextArea({
  name,
  label,
  defaultValue,
  rows,
  error,
}: {
  name: string;
  label: string;
  defaultValue: string;
  rows: number;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-body-sm font-medium">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        rows={rows}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        className={
          'w-full rounded-md border bg-surface px-3 py-2 text-body text-text ' +
          (error ? 'border-error' : 'border-border-control')
        }
      />
      {error ? <p className="text-caption text-error">{error}</p> : null}
    </div>
  );
}
