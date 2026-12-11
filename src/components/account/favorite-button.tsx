'use client';

import { Heart } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useState, useTransition } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';
import { ensureFavoritesLoaded, setFavoriteLocally, useIsFavorite } from '@/lib/favorites-store';
import { favoritesAction, toggleFavoriteAction } from '@/server/account/actions';

type Props = {
  productId: string;
  /** `product`: the large button next to "Add to cart"; `card`: the small heart over a card image. */
  variant?: 'product' | 'card';
};

/** The heart. Guests are pointed to the sign-in page instead of silently losing the click. */
export function FavoriteButton({ productId, variant = 'product' }: Props) {
  const t = useTranslations('account.favorite');
  const active = useIsFavorite(productId);
  const [needLogin, setNeedLogin] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => ensureFavoritesLoaded(favoritesAction), []);

  const click = () =>
    start(async () => {
      const res = await toggleFavoriteAction(productId, !active).catch(() => null);
      if (res?.status === 'login_required') {
        setNeedLogin(true);
      } else if (res?.status === 'added' || res?.status === 'removed') {
        setFavoriteLocally(productId, res.status === 'added');
        setNote(t(res.status));
      } else setNote(t('error'));
    });

  const heart = (
    <Heart
      aria-hidden
      strokeWidth={1.5}
      className={cn(
        variant === 'card' ? 'size-4' : 'size-5',
        active && 'fill-accent-clay text-accent-clay',
      )}
    />
  );
  return (
    <div className={cn(variant === 'card' ? 'absolute top-1 right-1 z-10' : 'relative shrink-0')}>
      <button
        type="button"
        aria-label={active ? t('remove') : t('add')}
        aria-pressed={active}
        disabled={pending}
        onClick={click}
        className={cn(
          'inline-flex items-center justify-center',
          variant === 'card'
            ? 'size-11'
            : 'size-13 rounded-md border border-border-control bg-surface',
        )}
      >
        {variant === 'card' ? (
          <span className="inline-flex size-8 items-center justify-center rounded-pill bg-surface shadow-sm">
            {heart}
          </span>
        ) : (
          heart
        )}
      </button>
      <span role="status" className="sr-only">
        {note}
      </span>
      {needLogin ? (
        <p
          role="alert"
          className="absolute top-full right-0 z-20 mt-1 w-56 rounded-md border border-border-subtle bg-surface p-3 text-body-sm text-text shadow-md"
        >
          {t('loginRequired')}{' '}
          <Link href="/account/login" className="underline">
            {t('login')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
