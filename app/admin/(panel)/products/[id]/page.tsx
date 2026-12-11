import { notFound } from 'next/navigation';
import { ProductEditor } from '@/components/admin/products/product-editor';
import { getEditorReferences, getProductForEdit } from '@/server/admin/products';
import { getPricingSettings } from '@/server/admin/pricing-settings';
import { requireAdmin } from '@/server/admin-guard';

export default async function EditProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string }>;
}) {
  await requireAdmin({ area: 'products' });
  const { id } = await params;
  const { created } = await searchParams;
  const [product, refs, pricing] = await Promise.all([
    getProductForEdit(id),
    getEditorReferences(),
    getPricingSettings(),
  ]);
  if (!product) notFound();
  const slug = product.form.translations.ro.slug;
  const shopUrl = product.form.status === 'ACTIVE' && slug ? `/p/${slug}` : null;
  return (
    <ProductEditor
      productId={product.id}
      initial={product.form}
      images={product.images.map((i) => ({ id: i.id, url: i.url, alt: i.alt }))}
      refs={refs}
      pricing={pricing}
      supplierStock={{
        value: product.supplierStock,
        syncedAt: product.supplierStockSyncedAt?.toISOString() ?? null,
      }}
      justCreated={created === '1'}
      shopUrl={shopUrl}
    />
  );
}
