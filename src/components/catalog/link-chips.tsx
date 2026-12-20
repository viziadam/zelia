import type { ComponentProps } from 'react';
import { chipClasses } from '@/components/ui/chip';
import { Link } from '@/i18n/navigation';

type Href = ComponentProps<typeof Link>['href'];

export type LinkChipItem = { key: string; href: Href; label: string };

/** A titled row of internal links (related categories, popular searches, "more in this category"). Renders nothing when empty. */
export function LinkChips({
  id,
  heading,
  items,
}: {
  id: string;
  heading: string;
  items: LinkChipItem[];
}) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h2 id={id} className="text-h4">
        {heading}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.key}>
            <Link href={i.href} className={chipClasses(false)}>
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
