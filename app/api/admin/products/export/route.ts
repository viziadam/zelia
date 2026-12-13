import { NextResponse } from 'next/server';
import { PRODUCT_STATUSES, type ProductStatusValue } from '@/domain/product-form';
import { exportProductsCsv } from '@/server/admin/product-import';
import type { ProductListFilters } from '@/server/admin/products';
import { getAdminOrNull } from '@/server/admin-guard';
import { writeAudit } from '@/server/audit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const admin = await getAdminOrNull('products');
  if (!admin) return new NextResponse(null, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const template = sp.get('template') === '1';
  const status = sp.get('status') ?? '';
  const stock = sp.get('stock') ?? '';
  const filters: ProductListFilters = {
    q: sp.get('q') ?? '',
    status: (PRODUCT_STATUSES as readonly string[]).includes(status)
      ? (status as ProductStatusValue)
      : 'all',
    categoryId: sp.get('category') || undefined,
    stock: stock === 'in' || stock === 'out' || stock === 'low' ? stock : 'all',
  };
  const csv = await exportProductsCsv(filters, template);
  if (!template) {
    await writeAudit({ adminUserId: admin.id, action: 'product.export', entityType: 'Product' });
  }
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${template ? 'products-template' : 'products'}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
