import { cn } from '@/lib/cn';

export type PlaceholderKind = 'bag' | 'suitcase' | 'backpack' | 'cosmetic';

/** Line-icon placeholder drawn on the sand background (real photos arrive from the supplier). */
export function PlaceholderImage({
  kind = 'bag',
  className,
}: {
  kind?: PlaceholderKind;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 120 150"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-full w-full text-border-control/70', className)}
    >
      {kind === 'bag' && (
        <>
          <path d="M42 62c0-18 8-30 18-30s18 12 18 30" />
          <path d="M32 62h56l6 44H26z" />
          <path d="M34 78h52" />
        </>
      )}
      {kind === 'suitcase' && (
        <>
          <rect x="34" y="34" width="52" height="82" rx="8" />
          <path d="M50 34v-8h20v8M49 48v56M60 48v56M71 48v56" />
          <circle cx="44" cy="124" r="3.5" />
          <circle cx="76" cy="124" r="3.5" />
        </>
      )}
      {kind === 'backpack' && (
        <>
          <path d="M44 44c0-8 7-14 16-14s16 6 16 14" />
          <path d="M38 44h44a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V52a8 8 0 0 1 8-8z" />
          <rect x="44" y="82" width="32" height="22" rx="3" />
        </>
      )}
      {kind === 'cosmetic' && (
        <>
          <rect x="26" y="58" width="68" height="46" rx="8" />
          <path d="M26 78h68M52 58v-6h16v6" />
        </>
      )}
    </svg>
  );
}
