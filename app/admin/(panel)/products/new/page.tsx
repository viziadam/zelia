import { ProductEditor } from '@/components/admin/products/product-editor';
import { emptyProductForm, getEditorReferences } from '@/server/admin/products';
import { getPricingSettings } from '@/server/admin/pricing-settings';
import { requireAdmin } from '@/server/admin-guard';

export default async function NewProductPage() {
  await requireAdmin({ area: 'products' });
  const [refs, pricing] = await Promise.all([getEditorReferences(), getPricingSettings()]);
  return (
    <ProductEditor
      productId={null}
      initial={emptyProductForm()}
      images={[]}
      refs={refs}
      pricing={pricing}
      supplierStock={null}
      justCreated={false}
      shopUrl={null}
    />
  );
}
