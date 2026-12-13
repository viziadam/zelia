import { cn } from '@/lib/cn';

type Props = {
  /** Color value from product data (e.g. attribute option), not a design token. */
  color: string;
  /** Visible/accessible color name: swatches are never color-only (design-terv p14). */
  name: string;
  active?: boolean;
  size?: 'sm' | 'md';
  className?: string;
};

export function Swatch({ color, name, active, size = 'sm', className }: Props) {
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className={cn(
        'inline-block shrink-0 rounded-pill border border-border-subtle',
        size === 'sm' ? 'size-3.5' : 'size-8',
        active && 'outline-2 outline-offset-2 outline-primary',
        className,
      )}
      style={{ backgroundColor: color }}
    />
  );
}
