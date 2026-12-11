import { notFound } from 'next/navigation';
import { PromotionEditor } from '@/components/admin/promotions/promotion-editor';
import { categoryOptions, getPromotionForm } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function EditPromotionPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin({ area: 'marketing' });
  const { id } = await params;
  const initial = await getPromotionForm(id);
  if (!initial) notFound();
  return (
    <PromotionEditor promotionId={id} initial={initial} categories={await categoryOptions()} />
  );
}
