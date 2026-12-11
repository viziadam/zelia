import Image from 'next/image';
import { Heart } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { Badge, type BadgeVariant } from '@/components/ui/badge';
import { Price } from '@/components/ui/price';
import type { Bani, Locale } from '@/domain/money';
import { cn } from '@/lib/cn';
import { PlaceholderImage, type PlaceholderKind } from './placeholder-image';
import { Swatch } from './swatch';

export type ProductCardData = {
  id: string;
  href: ComponentProps<typeof Link>['href'];
  name: string;
  brand: string;
  priceBani: Bani;
  compareAtBani?: Bani | null;
  imageUrl?: string | null;
  hoverImageUrl?: string | null;
  imageAlt?: string;
  placeholder?: PlaceholderKind;
  badges?: { variant: BadgeVariant; label: string }[];
  swatches?: { color: string; name: string }[];
};

type Props = {
  product: ProductCardData;
  locale: Locale;
  wishlistLabel: string;
  /** Slot for a quick-add button (single-variant products). */
  quickAdd?: ReactNode;
  /** `sizes` attribute for next/image; depends on the grid the card sits in. */
  sizes?: string;
  priority?: boolean;
  className?: string;
};

/** 4:5 image on a sand background (object-contain), flat card, optional hover image on desktop. */
export function ProductCard({
  product: p,
  locale,
  wishlistLabel,
  quickAdd,
  sizes = '(min-width:1280px) 25vw, (min-width:1024px) 33vw, 50vw',
  priority,
  className,
}: Props) {
  const isSvg = (u?: string | null) => !!u && u.endsWith('.svg');
  return (
    <article className={cn('group relative flex flex-col', className)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-surface-sand">
        {p.imageUrl ? (
          <Image
            src={p.imageUrl}
            alt={p.imageAlt ?? ''}
            fill
            sizes={sizes}
            priority={priority}
            unoptimized={isSvg(p.imageUrl)}
            className="object-contain"
          />
        ) : (
          <div className="absolute inset-0 p-[12%]">
            <PlaceholderImage kind={p.placeholder} />
          </div>
        )}
        {p.hoverImageUrl ? (
          <Image
            src={p.hoverImageUrl}
            alt=""
            fill
            sizes={sizes}
            unoptimized={isSvg(p.hoverImageUrl)}
            className="hidden object-contain opacity-0 transition-opacity duration-base ease-standard group-hover:opacity-100 md:block"
          />
        ) : null}
        {p.badges?.length ? (
          <div className="absolute top-2 left-2 flex flex-col items-start gap-1">
            {p.badges.map((b) => (
              <Badge key={b.label} variant={b.variant}>
                {b.label}
              </Badge>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          aria-label={wishlistLabel}
          className="absolute top-1 right-1 z-10 inline-flex size-11 items-center justify-center"
        >
          <span className="inline-flex size-8 items-center justify-center rounded-pill bg-surface shadow-sm">
            <Heart aria-hidden strokeWidth={1.5} className="size-4" />
          </span>
        </button>
      </div>
      <div className="mt-3 flex flex-1 flex-col gap-1">
        <p className="text-eyebrow text-text-muted">{p.brand}</p>
        <h3 className="line-clamp-2 text-body-sm font-normal">
          <Link href={p.href} className="after:absolute after:inset-0 after:content-['']">
            {p.name}
          </Link>
        </h3>
        <Price amount={p.priceBani} compareAt={p.compareAtBani} locale={locale} />
        {p.swatches?.length ? (
          <div className="relative z-10 mt-1 flex items-center gap-1.5">
            {p.swatches.map((s) => (
              <Swatch key={s.name} color={s.color} name={s.name} />
            ))}
          </div>
        ) : null}
        {quickAdd ? <div className="relative z-10 mt-2">{quickAdd}</div> : null}
      </div>
    </article>
  );
}
