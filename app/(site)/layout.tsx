import type { ReactNode } from 'react';
import { RootHtml } from '@/components/root-html';

export default function SiteLayout({ children }: { children: ReactNode }) {
  return <RootHtml lang="ro">{children}</RootHtml>;
}
