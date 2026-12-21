import { redirect } from 'next/navigation';
import { requireAdmin } from '@/server/admin-guard';

export default async function SeoIndex() {
  await requireAdmin({ area: 'growth' });
  redirect('/admin/seo/audit');
}
