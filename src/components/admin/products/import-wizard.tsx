'use client';

import { useRef, useState, useTransition } from 'react';
import { useAdminT } from '@/admin/i18n-client';
import { Badge, Button, Checkbox, Select } from '@/components/ui';
import { IMPORT_FIELD_KEYS } from '@/domain/product-import';
import {
  previewImportAction,
  runImportAction,
  type PreviewState,
} from '@/server/admin/products-actions';
import type { ImportReport } from '@/server/admin/product-import';

// A file download, not a page: a plain anchor is right.
const TEMPLATE_URL = '/api/admin/products/export?template=1';

type Preview = Extract<PreviewState, { ok: true }>;

export function ImportWizard() {
  const t = useAdminT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<(string | null)[]>([]);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<'read' | 'dry' | 'run' | null>(null);

  const fileError = (code: string) =>
    t(
      `products.import.fileError.${['empty', 'too_large', 'too_many_rows', 'bad_csv', 'no_sku_column'].includes(code) ? code : 'generic'}`,
    );

  function read() {
    const f = fileRef.current?.files?.[0];
    if (!f) return;
    setFile(f);
    setReport(null);
    setError(null);
    setBusy('read');
    const body = new FormData();
    body.set('file', f);
    start(async () => {
      try {
        const res = await previewImportAction(body);
        if (res.ok) {
          setPreview(res);
          setMapping(res.mapping);
        } else {
          setPreview(null);
          setError(fileError(res.code));
        }
      } catch {
        setError(t('products.import.fileError.generic'));
      } finally {
        setBusy(null);
      }
    });
  }

  function run(dryRun: boolean) {
    if (!file) return;
    setBusy(dryRun ? 'dry' : 'run');
    setError(null);
    const body = new FormData();
    body.set('file', file);
    body.set('mapping', JSON.stringify(mapping));
    if (dryRun) body.set('dryRun', '1');
    start(async () => {
      try {
        const res = await runImportAction(body);
        if (res.ok) setReport(res);
        else {
          setReport(null);
          setError(fileError(res.code));
        }
      } catch {
        setError(t('products.import.fileError.generic'));
      } finally {
        setBusy(null);
      }
    });
  }

  const reason = (e: { field: string; code: string; detail?: string }) => {
    const known = [
      'required',
      'invalid',
      'too_long',
      'duplicate_in_file',
      'unknown_category',
      'unknown_supplier',
      'slug_taken',
      'sku_taken',
      'not_found',
      'bad_reference',
    ].includes(e.code);
    return t('products.import.fieldError', {
      field: e.field,
      reason: known ? t(`products.import.code.${e.code}`, { detail: e.detail ?? '' }) : e.code,
    });
  };

  const rows = report?.ok ? report.rows.filter((r) => !onlyErrors || r.action === 'error') : [];

  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <p className="text-body-sm text-text-muted">{t('products.import.intro')}</p>

      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border-subtle p-4">
        <label className="flex flex-col gap-1.5 text-body-sm font-medium">
          {t('products.import.file')}
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={() => setPreview(null)}
          />
        </label>
        <Button type="button" loading={busy === 'read'} onClick={read}>
          {busy === 'read' ? t('products.import.reading') : t('products.import.read')}
        </Button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- file download, not a page */}
        <a href={TEMPLATE_URL} className="text-body-sm underline underline-offset-2">
          {t('products.import.template')}
        </a>
      </div>

      <p
        role="alert"
        className={
          error
            ? 'rounded-md border-l-4 border-error bg-accent-clay-soft px-3 py-2 text-body-sm text-error'
            : 'sr-only'
        }
      >
        {error ?? ''}
      </p>

      {preview ? (
        <section className="flex flex-col gap-3" aria-labelledby="map-title">
          <h2 id="map-title" className="text-h4">
            {t('products.import.mappingTitle')}
          </h2>
          <p className="text-body-sm text-text-muted">
            {t('products.import.mappingHint')}{' '}
            {t('products.import.rowsInFile', { count: preview.rowCount })}
          </p>
          <div className="overflow-x-auto rounded-lg border border-border-subtle">
            <table className="w-full text-left text-body-sm">
              <thead className="bg-surface-sand text-text-muted">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.column')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.sample')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.field')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {preview.headers.map((h, i) => (
                  <tr key={i} className="border-t border-border-subtle align-top">
                    <th scope="row" className="p-3 font-medium whitespace-nowrap">
                      {h}
                    </th>
                    <td className="max-w-80 truncate p-3 text-text-muted">
                      {preview.sample
                        .map((r) => r[i] ?? '')
                        .filter(Boolean)
                        .join(' · ')}
                    </td>
                    <td className="p-3">
                      <Select
                        label={`${t('products.import.field')}: ${h}`}
                        value={mapping[i] ?? ''}
                        onChange={(e) =>
                          setMapping((cur) =>
                            cur.map((v, j) => (j === i ? e.target.value || null : v)),
                          )
                        }
                        className="[&>label]:sr-only"
                      >
                        <option value="">{t('products.import.skip')}</option>
                        {IMPORT_FIELD_KEYS.map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              loading={busy === 'dry'}
              disabled={pending}
              onClick={() => run(true)}
            >
              {t('products.import.dryRun')}
            </Button>
            <Button
              type="button"
              loading={busy === 'run'}
              disabled={pending}
              onClick={() => run(false)}
            >
              {t('products.import.run')}
            </Button>
          </div>
        </section>
      ) : null}

      {report?.ok ? (
        <section className="flex flex-col gap-3" aria-labelledby="result-title">
          <h2 id="result-title" className="text-h4">
            {t('products.import.resultTitle')}
          </h2>
          <p role="status" className="text-body-sm font-medium" data-testid="import-summary">
            {t(report.dryRun ? 'products.import.dryDone' : 'products.import.runDone', {
              created: report.created,
              updated: report.updated,
              failed: report.failed,
            })}
          </p>
          {report.failed === 0 ? (
            <p className="text-body-sm text-success">{t('products.import.noErrors')}</p>
          ) : (
            <Checkbox
              label={t('products.import.onlyErrors')}
              checked={onlyErrors}
              onChange={(e) => setOnlyErrors(e.target.checked)}
            />
          )}
          <div className="overflow-x-auto rounded-lg border border-border-subtle">
            <table className="w-full text-left text-body-sm">
              <thead className="bg-surface-sand text-text-muted">
                <tr>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.line')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.sku')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.result')}
                  </th>
                  <th scope="col" className="p-3 font-medium">
                    {t('products.import.details')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.line} className="border-t border-border-subtle align-top">
                    <td className="p-3 tabular-nums">{r.line}</td>
                    <td className="p-3">{r.sku || '–'}</td>
                    <td className="p-3">
                      <Badge
                        variant={
                          r.action === 'error' ? 'sale' : r.action === 'update' ? 'info' : 'new'
                        }
                      >
                        {t(`products.import.action.${r.action}`)}
                      </Badge>
                    </td>
                    <td className="p-3">
                      {r.errors.length ? (
                        <ul className="list-inside list-disc">
                          {r.errors.map((e, i) => (
                            <li key={i}>{reason(e)}</li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
