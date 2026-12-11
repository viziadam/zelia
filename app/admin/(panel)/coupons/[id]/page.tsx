import { notFound } from 'next/navigation';
import { CouponEditor } from '@/components/admin/coupons/coupon-editor';
import { getCouponForm } from '@/server/admin/coupons';
import { categoryOptions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function EditCouponPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin({ area: 'marketing' });
  const { id } = await params;
  const initial = await getCouponForm(id);
  if (!initial) notFound();
  return <CouponEditor couponId={id} initial={initial} categories={await categoryOptions()} />;
}
