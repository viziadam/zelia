import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/cn';

/** Text logo placeholder; the real logo comes from the admin settings. */
export function Logo({
  brand,
  label,
  className,
}: {
  brand: string;
  label: string;
  className?: string;
}) {
  return (
    <Link
      href="/"
      aria-label={label}
      className={cn(
        'font-display text-[22px] leading-none font-medium tracking-wide uppercase',
        className,
      )}
    >
      {brand}
    </Link>
  );
}
