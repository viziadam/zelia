import type { ReactNode } from 'react';
import '@/styles/globals.css';
import { fontVariables } from '@/styles/fonts';

export function RootHtml({ lang, children }: { lang: string; children: ReactNode }) {
  return (
    <html lang={lang} className={fontVariables}>
      <body className="min-h-dvh bg-bg text-text antialiased">{children}</body>
    </html>
  );
}
