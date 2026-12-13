'use server';

import { AuthError } from 'next-auth';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { ADMIN_LOCALE_COOKIE, isAdminLocale } from '@/admin/i18n';
import { writeAudit } from '@/server/audit';
import { auth, signIn, signOut, updateSession } from '@/server/auth';
import { prisma } from '@/server/db';

export type LoginState = { error?: 'invalid' | 'locked' | 'rate' } | null;

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  try {
    await signIn('credentials', {
      email: String(formData.get('email') ?? ''),
      password: String(formData.get('password') ?? ''),
      code: String(formData.get('code') ?? ''),
      redirect: false,
    });
  } catch (e) {
    if (e instanceof AuthError) {
      const code = (e as AuthError & { code?: string }).code;
      return { error: code === 'locked' ? 'locked' : code === 'rate' ? 'rate' : 'invalid' };
    }
    throw e;
  }
  redirect('/admin');
}

export async function logoutAction(): Promise<void> {
  const session = await auth();
  if (session?.adminId)
    await writeAudit({
      adminUserId: session.adminId,
      action: 'admin.logout',
      entityType: 'AdminUser',
      entityId: session.adminId,
    });
  await signOut({ redirectTo: '/admin/login' });
}

export async function setAdminLocaleAction(locale: string): Promise<void> {
  if (!isAdminLocale(locale)) return;
  (await cookies()).set(ADMIN_LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  const session = await auth();
  if (session?.adminId) {
    await prisma.adminUser.update({ where: { id: session.adminId }, data: { locale } });
    await updateSession({ locale });
  }
}
