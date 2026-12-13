import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { RootHtml } from '@/components/root-html';
import ro from '../../messages/shop/ro.json';

export default function DevLayout({ children }: { children: ReactNode }) {
  // Developer-only pages: never served in production builds.
  if (process.env.NODE_ENV === 'production') notFound();
  return (
    <RootHtml lang="ro">
      <NextIntlClientProvider locale="ro" messages={{ account: ro.account }}>
        {children}
      </NextIntlClientProvider>
    </RootHtml>
  );
}
