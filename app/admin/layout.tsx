import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminI18nProvider } from '@/admin/i18n-client';
import { loadAdminMessages } from '@/admin/i18n';
import { RootHtml } from '@/components/root-html';
import { getAdminLocale } from '@/server/admin-guard';
import { auth } from '@/server/auth';
import { getStoreInfo } from '@/server/store-settings';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default async function AdminRootLayout({ children }: { children: ReactNode }) {
  // Cookie first, then the signed-in admin's saved language, so the shell and the pages always agree.
  const locale = await getAdminLocale((await auth())?.locale);
  const messages = await loadAdminMessages(locale);
  const { brandName } = await getStoreInfo();
  return (
    <RootHtml lang={locale}>
      <AdminI18nProvider locale={locale} messages={messages} storeName={brandName}>
        {children}
      </AdminI18nProvider>
    </RootHtml>
  );
}
