import { redirect } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getCurrentCustomer } from '@/server/customer-auth';

/** Every account page calls this itself (a layout alone is not a security boundary). */
export async function requireCustomer(locale: AppLocale) {
  const customer = await getCurrentCustomer();
  if (!customer) redirect({ href: '/account/login', locale });
  return customer!;
}
