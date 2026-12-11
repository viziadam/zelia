import type { ComponentProps, ReactNode } from 'react';
import type { CategoryNode } from '@/data/categories';
import { Link } from '@/i18n/navigation';

type Href = ComponentProps<typeof Link>['href'];

export const categoryHref = (node: Pick<CategoryNode, 'path'>) =>
  ({ pathname: '/[...path]', params: { path: node.path } }) as unknown as Href;

export function CategoryLink({
  node,
  children,
  ...rest
}: { node: CategoryNode; children?: ReactNode } & Omit<ComponentProps<typeof Link>, 'href'>) {
  return (
    <Link href={categoryHref(node)} {...rest}>
      {children ?? node.name}
    </Link>
  );
}
