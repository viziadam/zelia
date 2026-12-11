'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';
import {
  saveSupplierConnection,
  syncFeedNow,
  type FeedSyncActionResult,
  testSupplierConnection,
  type TestResult,
} from '@/server/admin/integrations';
import { forwardOrderToSupplier, resetForwarding } from '@/server/suppliers/forward';
import { importSupplierStock, type StockImportResult } from '@/server/suppliers/stock-import';
import { writeAudit } from '@/server/audit';
import type { SettingsState } from '@/server/admin/settings-actions';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export async function saveSupplierAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const str = (k: string) => (typeof fd.get(k) === 'string' ? (fd.get(k) as string) : '');
  const r = await saveSupplierConnection(
    admin.id,
    {
      adapterId: str('adapterId'),
      email: str('email'),
      autoForward: fd.get('autoForward') === 'on',
    },
    {
      feed: {
        url: str('feedUrl'),
        headerName: str('feedHeaderName'),
        headerValue: str('feedHeaderValue'),
        clearHeader: fd.get('feedClearHeader') === 'on',
        format: str('feedFormat'),
        delimiter: str('feedDelimiter'),
        itemPath: str('feedItemPath'),
        skuField: str('feedSkuField'),
        quantityField: str('feedQuantityField'),
        priceField: str('feedPriceField'),
        priceKind: str('feedPriceKind'),
        intervalMinutes: str('feedIntervalMinutes'),
        missingAsZero: fd.get('feedMissingAsZero') === 'on',
      },
      shoprenter: {
        shopName: str('shoprenterShopName'),
        clientId: str('shoprenterClientId'),
        clientSecret: str('shoprenterClientSecret'),
        regenerateKey: fd.get('shoprenterRegenerateKey') === 'on',
        intervalMinutes: str('shoprenterIntervalMinutes'),
        priceKind: str('shoprenterPriceKind'),
        stockField: str('shoprenterStockField'),
        priceField: str('shoprenterPriceField'),
        shippedStatuses: str('shoprenterShippedStatuses'),
        cancelledStatuses: str('shoprenterCancelledStatuses'),
      },
    },
  );
  if (!r.ok) return { ok: false, errors: r.errors };
  revalidatePath('/admin/integrations');
  return { ok: true };
}

export async function syncFeedAction(): Promise<FeedSyncActionResult> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await syncFeedNow(admin.id);
  revalidatePath('/admin/integrations');
  return r;
}

export async function testSupplierAction(): Promise<TestResult> {
  const admin = await requireAdmin({ area: 'integrations' });
  const r = await testSupplierConnection(admin.id);
  revalidatePath('/admin/integrations');
  return r;
}

export type StockUploadState =
  | { ok: false; code: 'no_file' | 'too_large' | 'no_header' | 'empty' }
  | Extract<StockImportResult, { ok: true }>;

export async function uploadStockAction(fd: FormData): Promise<StockUploadState> {
  const admin = await requireAdmin({ area: 'integrations' });
  const file = fd.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, code: 'no_file' };
  if (file.size > MAX_FILE_BYTES) return { ok: false, code: 'too_large' };
  const r = await importSupplierStock(await file.text());
  if (!r.ok) return r;
  await writeAudit({
    adminUserId: admin.id,
    action: 'integration.supplier.stock_csv',
    entityType: 'IntegrationConnection',
    after: { updated: r.updated, unchanged: r.unchanged, unknown: r.unknown.length },
  });
  revalidatePath('/admin/integrations');
  return r;
}

export type ForwardActionResult =
  { ok: true; status: 'sent' | 'sheet' } | { ok: false; code: string; error?: string };

/** "Forward to supplier" on the order page; orders and integrations are different areas, the order area applies. */
export async function forwardOrderAction(
  orderId: string,
  opts: { retry?: boolean } = {},
): Promise<ForwardActionResult> {
  const admin = await requireAdmin({ area: 'orders' });
  if (opts.retry) await resetForwarding(orderId);
  const r = await forwardOrderToSupplier(orderId, { actorId: admin.id });
  if (r.ok) {
    await writeAudit({
      adminUserId: admin.id,
      action: 'order.forward',
      entityType: 'Order',
      entityId: orderId,
      after: { externalId: r.externalId, status: r.status },
    });
    revalidatePath(`/admin/orders/${orderId}`);
    return { ok: true, status: r.status };
  }
  revalidatePath(`/admin/orders/${orderId}`);
  return { ok: false, code: r.code, error: r.error };
}
