import { getTranslations } from 'next-intl/server';
import type { ComponentProps } from 'react';
import { Swatch } from '@/components/shop/swatch';
import { chipClasses } from '@/components/ui/chip';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import type { VariantOption } from '@/server/catalog/product';

type Href = ComponentProps<typeof Link>['href'];
const productHref = (slug: string) =>
  ({ pathname: '/p/[slug]', params: { slug } }) as unknown as Href;

/** Colour swatches and size chips; each is a real link to the variant's own URL (SPEC 4.4). */
export async function VariantSelector({
  colors,
  sizes,
}: {
  colors: VariantOption[];
  sizes: VariantOption[];
}) {
  const t = await getTranslations('product');
  const activeColor = colors.find((c) => c.active);
  const activeSize = sizes.find((s) => s.active);
  return (
    <div className="flex flex-col gap-4">
      {colors.length > 1 ? (
        <div>
          <p className="mb-2 text-body-sm font-medium">
            {t('colorValue', { name: activeColor?.name ?? '' })}
          </p>
          <ul className="flex flex-wrap gap-1">
            {colors.map((c) => (
              <li key={c.key}>
                <Link
                  href={productHref(c.slug)}
                  aria-current={c.active ? 'true' : undefined}
                  aria-label={c.soldOut ? t('soldOutVariant', { name: c.name }) : c.name}
                  title={c.name}
                  className="inline-flex size-11 items-center justify-center rounded-pill"
                >
                  <span className={cn('relative inline-flex', c.soldOut && 'opacity-50')}>
                    <Swatch
                      color={c.colorHex ?? 'transparent'}
                      name={c.name}
                      size="md"
                      active={c.active}
                    />
                    {c.soldOut ? (
                      <span
                        aria-hidden
                        className="absolute inset-x-0 top-1/2 h-px -rotate-45 bg-primary"
                      />
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {sizes.length > 1 ? (
        <div>
          <p className="mb-2 text-body-sm font-medium">
            {t('sizeValue', { name: activeSize?.name ?? '' })}
          </p>
          <ul className="flex flex-wrap gap-2">
            {sizes.map((s) => (
              <li key={s.key}>
                <Link
                  href={productHref(s.slug)}
                  aria-current={s.active ? 'true' : undefined}
                  aria-label={s.soldOut ? t('soldOutVariant', { name: s.name }) : s.name}
                  className={cn(
                    chipClasses(s.active),
                    'h-11 px-4',
                    s.soldOut && !s.active && 'text-text-muted line-through',
                  )}
                >
                  {s.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
