import { forbidden, redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { canAccess, type AdminArea, type AdminRole } from '@/domain/admin-permissions';
import {
  ADMIN_LOCALE_COOKIE,
  DEFAULT_ADMIN_LOCALE,
  isAdminLocale,
  type AdminLocale,
} from '@/admin/i18n';
import { auth } from './auth';
import { prisma } from './db';

export type AdminContext = {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  locale: AdminLocale;
  mfa: 'ok' | 'setup';
};

/** Language of the admin UI: cookie first (also on the login page), then the user's setting, then Hungarian. */
export async function getAdminLocale(userLocale?: string): Promise<AdminLocale> {
  const c = (await cookies()).get(ADMIN_LOCALE_COOKIE)?.value;
  if (isAdminLocale(c)) return c;
  return isAdminLocale(userLocale) ? userLocale : DEFAULT_ADMIN_LOCALE;
}

/**
 * Server-side guard for admin pages and actions. Re-reads the user (active flag and role are authoritative in the
 * database, not in the token). Sessions that still need 2FA enrolment only reach the enrolment page.
 */
export async function requireAdmin(
  opts: { area?: AdminArea; allowSetup?: boolean } = {},
): Promise<AdminContext> {
  const session = await auth();
  if (!session?.adminId) redirect('/admin/login');
  const admin = await prisma.adminUser.findUnique({ where: { id: session.adminId } });
  if (!admin || !admin.active) redirect('/admin/login');
  const mfa = session.mfa;
  if (mfa !== 'ok' && !opts.allowSetup) redirect('/admin/setup-2fa');
  if (opts.area && !canAccess(admin.role, opts.area)) forbidden();
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    locale: await getAdminLocale(admin.locale),
    mfa,
  };
}

/** Like requireAdmin, but for route handlers: returns null instead of redirecting. */
export async function getAdminOrNull(area: AdminArea): Promise<AdminContext | null> {
  const session = await auth();
  if (!session?.adminId || session.mfa !== 'ok') return null;
  const admin = await prisma.adminUser.findUnique({ where: { id: session.adminId } });
  if (!admin || !admin.active || !canAccess(admin.role, area)) return null;
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    locale: await getAdminLocale(admin.locale),
    mfa: 'ok',
  };
}
