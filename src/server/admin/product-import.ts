import { parseCsv, toCsv, unescapeCell } from '@/domain/csv';
import {
  IMPORT_FIELD_KEYS,
  autoMapping,
  formToRow,
  rowToForm,
  type ImportLookups,
  type RowError,
} from '@/domain/product-import';
import { emptyFormInput, validateProductForm } from '@/domain/product-form';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import {
  findSaveConflict,
  getProductForEdit,
  productWhere,
  saveProduct,
  type ProductListFilters,
} from './products';

export const MAX_IMPORT_ROWS = 2000;
export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

export type ImportRowResult = {
  /** 1-based line in the file (the header is line 1). */
  line: number;
  sku: string;
  action: 'create' | 'update' | 'error';
  errors: RowError[];
};

export type ImportReport =
  | {
      ok: true;
      dryRun: boolean;
      rows: ImportRowResult[];
      created: number;
      updated: number;
      failed: number;
    }
  | { ok: false; code: 'empty' | 'too_large' | 'too_many_rows' | 'bad_csv' | 'no_sku_column' };

async function loadLookups(): Promise<ImportLookups> {
  const [categories, suppliers] = await Promise.all([
    prisma.category.findMany({ select: { id: true, key: true } }),
    prisma.supplier.findMany({ select: { id: true, code: true } }),
  ]);
  return {
    categoryIdByKey: new Map(categories.map((c) => [c.key, c.id])),
    categoryKeyById: new Map(categories.map((c) => [c.id, c.key])),
    supplierIdByCode: new Map(suppliers.map((s) => [s.code, s.id])),
    supplierCodeById: new Map(suppliers.map((s) => [s.id, s.code])),
  };
}

/** Header names + suggested mapping + the first rows, for the mapping step. */
export function previewCsv(text: string) {
  if (Buffer.byteLength(text) > MAX_IMPORT_BYTES)
    return { ok: false as const, code: 'too_large' as const };
  const parsed = parseCsv(text);
  if (parsed.error) return { ok: false as const, code: 'bad_csv' as const };
  const [headers, ...rows] = parsed.rows;
  if (!headers || rows.length === 0) return { ok: false as const, code: 'empty' as const };
  return {
    ok: true as const,
    headers,
    mapping: autoMapping(headers),
    sample: rows.slice(0, 3),
    rowCount: rows.length,
  };
}

/**
 * Imports (or, with `dryRun`, only checks) a product CSV. Products are matched by SKU: unknown SKUs are created,
 * known ones updated with the non-empty cells. Every row goes through the same validation and save path as the
 * admin form; bad rows are reported and skipped, good rows are saved one by one.
 */
export async function runImport(
  adminId: string,
  text: string,
  mapping: (string | null)[],
  dryRun: boolean,
): Promise<ImportReport> {
  if (Buffer.byteLength(text) > MAX_IMPORT_BYTES) return { ok: false, code: 'too_large' };
  const parsed = parseCsv(text);
  if (parsed.error) return { ok: false, code: 'bad_csv' };
  const [headers, ...dataRows] = parsed.rows;
  if (!headers || dataRows.length === 0) return { ok: false, code: 'empty' };
  if (dataRows.length > MAX_IMPORT_ROWS) return { ok: false, code: 'too_many_rows' };
  const columns = headers.map((_, i) =>
    mapping[i] && IMPORT_FIELD_KEYS.includes(mapping[i]!) ? mapping[i]! : null,
  );
  if (!columns.includes('sku')) return { ok: false, code: 'no_sku_column' };

  const lookups = await loadLookups();
  const seenSkus = new Set<string>();
  const slugOwners = new Map<string, string>(); // "locale:slug" -> sku within this file
  const rows: ImportRowResult[] = [];

  for (const [index, cells] of dataRows.entries()) {
    const line = index + 2;
    const row: Record<string, string> = {};
    columns.forEach((key, i) => {
      if (key && !(key in row)) row[key] = unescapeCell(cells[i] ?? '');
    });
    const sku = (row.sku ?? '').trim();
    const fail = (errors: RowError[]) => rows.push({ line, sku, action: 'error', errors });
    if (!sku) {
      fail([{ field: 'sku', code: 'required' }]);
      continue;
    }
    if (seenSkus.has(sku)) {
      fail([{ field: 'sku', code: 'duplicate_in_file' }]);
      continue;
    }
    seenSkus.add(sku);

    const existing = await prisma.product.findUnique({ where: { sku }, select: { id: true } });
    const base = existing ? (await getProductForEdit(existing.id))!.form : emptyFormInput();
    const mapped = rowToForm(base, row, lookups);
    const { errors, data } = validateProductForm(mapped.form);
    const all: RowError[] = [
      ...mapped.errors,
      ...Object.entries(errors).map(([field, code]) => ({ field, code })),
    ];
    if (!data || all.length) {
      fail(all);
      continue;
    }
    const clash = await findSaveConflict(prisma, existing?.id ?? null, data);
    const slugClash = (['ro', 'hu', 'en'] as const)
      .map((l) => (data.translations[l] ? `${l}:${data.translations[l].slug}` : null))
      .find((k) => k && slugOwners.has(k));
    if (clash || slugClash) {
      fail([
        clash
          ? { field: clash.code === 'sku_taken' ? 'sku' : 'slug', code: clash.code }
          : { field: 'slug', code: 'slug_taken' },
      ]);
      continue;
    }
    for (const l of ['ro', 'hu', 'en'] as const)
      if (data.translations[l]) slugOwners.set(`${l}:${data.translations[l].slug}`, sku);

    if (dryRun) {
      rows.push({ line, sku, action: existing ? 'update' : 'create', errors: [] });
      continue;
    }
    const saved = await saveProduct(adminId, existing?.id ?? null, data);
    if (!saved.ok) fail([{ field: saved.code === 'sku_taken' ? 'sku' : 'slug', code: saved.code }]);
    else rows.push({ line, sku, action: existing ? 'update' : 'create', errors: [] });
  }

  const count = (a: ImportRowResult['action']) => rows.filter((r) => r.action === a).length;
  const report = {
    ok: true as const,
    dryRun,
    rows,
    created: count('create'),
    updated: count('update'),
    failed: count('error'),
  };
  if (!dryRun) {
    await writeAudit({
      adminUserId: adminId,
      action: 'product.import',
      entityType: 'Product',
      after: { created: report.created, updated: report.updated, failed: report.failed },
    });
  }
  return report;
}

const EXAMPLE_ROW: Record<string, string> = {
  sku: 'EXAMPLE-1',
  brand: 'Zellia',
  status: 'DRAFT',
  categories: 'backpacks|travel',
  price: '149,99',
  name_ro: 'Rucsac de oraș',
  name_hu: 'Városi hátizsák',
  name_en: 'City backpack',
  supplier: 'zellia',
  packaging: 'carton:120|polyethylene:5',
  out_of_stock: 'SHOW_SOLD_OUT',
};

export async function exportProductsCsv(
  filters: ProductListFilters | null,
  template = false,
): Promise<string> {
  const header = [...IMPORT_FIELD_KEYS];
  if (template) return toCsv([header, header.map((k) => EXAMPLE_ROW[k] ?? '')]);
  const lookups = await loadLookups();
  const products = await prisma.product.findMany({
    where: productWhere(filters ?? {}),
    orderBy: { sku: 'asc' },
    select: { id: true },
    take: MAX_EXPORT_ROWS,
  });
  const rows: string[][] = [header];
  // TODO(scale): one query per product; fine up to a few thousand products, batch it before the catalog grows.
  for (const { id } of products) {
    const edit = await getProductForEdit(id);
    if (!edit) continue;
    const row = formToRow(edit.form, lookups);
    rows.push(header.map((k) => row[k] ?? ''));
  }
  return toCsv(rows);
}

export const MAX_EXPORT_ROWS = 10_000;
