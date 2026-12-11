import { parseStockCsv, type StockCsvResult } from '@/domain/supplier';
import { prisma } from '@/server/db';
import { recordRun } from './runs';

export type StockImportResult =
  | { ok: false; code: 'no_header' | 'too_large' | 'empty' }
  | {
      ok: true;
      updated: number;
      unchanged: number;
      unknown: string[];
      errors: StockCsvResult['errors'];
    };

const MAX_ROWS = 20_000;

/**
 * Applies a supplier stock CSV (`sku;quantity`): the SKU is matched to the product's supplier SKU,
 * falling back to our own SKU while a product is not mapped yet. Unknown SKUs and bad rows are
 * reported, never fatal. The available quantity shown in the shop is this minus the product's buffer.
 */
export async function importSupplierStock(
  csv: string,
  now = new Date(),
): Promise<StockImportResult> {
  const parsed = parseStockCsv(csv);
  if (!parsed.header) return { ok: false, code: 'no_header' };
  if (parsed.rows.length > MAX_ROWS) return { ok: false, code: 'too_large' };
  if (parsed.rows.length === 0 && parsed.errors.length === 0) return { ok: false, code: 'empty' };

  const skus = parsed.rows.map((r) => r.sku);
  const products = await prisma.product.findMany({
    where: { OR: [{ supplierSku: { in: skus } }, { sku: { in: skus } }] },
    select: { id: true, sku: true, supplierSku: true, supplierStock: true },
  });
  const bySupplierSku = new Map(
    products.filter((p) => p.supplierSku).map((p) => [p.supplierSku!, p]),
  );
  const byOwnSku = new Map(products.map((p) => [p.sku, p]));

  let updated = 0;
  let unchanged = 0;
  const unknown: string[] = [];
  const writes: ReturnType<typeof prisma.product.update>[] = [];
  for (const row of parsed.rows) {
    const p = bySupplierSku.get(row.sku) ?? byOwnSku.get(row.sku);
    if (!p) {
      unknown.push(row.sku);
      continue;
    }
    if (p.supplierStock === row.quantity) unchanged++;
    else updated++;
    writes.push(
      prisma.product.update({
        where: { id: p.id },
        data: { supplierStock: row.quantity, supplierStockSyncedAt: now },
      }),
    );
  }
  for (let i = 0; i < writes.length; i += 200) await prisma.$transaction(writes.slice(i, i + 200));

  await recordRun({
    job: 'stock-csv',
    ok: true,
    stats: {
      rows: parsed.rows.length,
      updated,
      unchanged,
      unknown: unknown.length,
      errors: parsed.errors.length,
    },
    logs: unknown.length
      ? [
          {
            level: 'warn',
            message: `${unknown.length} unknown SKU(s)`,
            data: { sample: unknown.slice(0, 20) },
          },
        ]
      : [],
  });
  return { ok: true, updated, unchanged, unknown, errors: parsed.errors };
}
