import { CouponEditor } from '@/components/admin/coupons/coupon-editor';
import { emptyCouponForm } from '@/domain/coupon-form';
import { categoryOptions } from '@/server/admin/promotions';
import { requireAdmin } from '@/server/admin-guard';

export default async function NewCouponPage() {
  await requireAdmin({ area: 'marketing' });
  return (
    <CouponEditor
      couponId={null}
      initial={emptyCouponForm()}
      categories={await categoryOptions()}
    />
  );
}
