import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AdminI18nProvider } from '@/admin/i18n-client';
import { loadAdminMessages } from '@/admin/i18n';
import { RootHtml } from '@/components/root-html';
import { getAdminLocale } from '@/server/admin-guard';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };

export default async function AdminRootLayout({ children }: { children: ReactNode }) {
  const locale = await getAdminLocale();
  const messages = await loadAdminMessages(locale);
  return (
    <RootHtml lang={locale}>
      <AdminI18nProvider locale={locale} messages={messages}>
        {children}
      </AdminI18nProvider>
    </RootHtml>
  );
}
