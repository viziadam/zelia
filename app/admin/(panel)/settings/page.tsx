import { redirect } from 'next/navigation';
import { requireAdmin } from '@/server/admin-guard';

export default async function SettingsIndex() {
  await requireAdmin({ area: 'settings' });
  redirect('/admin/settings/store');
}
