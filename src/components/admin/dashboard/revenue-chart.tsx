import type { DayPoint } from '@/domain/dashboard';

/** Bars of the daily revenue. Plain SVG (no chart library); every bar has a text alternative. */
export function RevenueChart({
  points,
  label,
  barLabel,
}: {
  points: DayPoint[];
  label: string;
  /** Text of one bar (shown on hover and read by assistive technology). */
  barLabel: (p: DayPoint) => string;
}) {
  const max = Math.max(1, ...points.map((p) => p.revenueBani));
  const W = 600;
  const H = 160;
  const gap = 4;
  const bar = (W - gap * (points.length - 1)) / points.length;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="h-40 w-full text-accent-pine"
      data-testid="revenue-chart"
      preserveAspectRatio="none"
    >
      <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="stroke-border-control" />
      {points.map((p, i) => {
        const h = p.revenueBani === 0 ? 2 : Math.max(3, (p.revenueBani / max) * (H - 8));
        return (
          <rect
            key={p.day}
            x={i * (bar + gap)}
            y={H - h}
            width={bar}
            height={h}
            rx="2"
            fill="currentColor"
            opacity={p.revenueBani === 0 ? 0.25 : 1}
          >
            <title>{barLabel(p)}</title>
          </rect>
        );
      })}
    </svg>
  );
}
