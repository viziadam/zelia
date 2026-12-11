import { PromotionEditor } from '@/components/admin/promotions/promotion-editor';
import { emptyPromotionForm } from '@/domain/promotion-form';
import { categoryOptions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function NewPromotionPage() {
  await requireAdmin({ area: 'marketing' });
  return (
    <PromotionEditor
      promotionId={null}
      initial={emptyPromotionForm()}
      categories={await categoryOptions()}
    />
  );
}
