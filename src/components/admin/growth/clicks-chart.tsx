import type { DayPoint } from '@/domain/growth/overview';

export type ChartNote = { date: string; label: string };

/**
 * Daily organic clicks as a line, with a dashed vertical mark on the days something was done (a sale started).
 * Plain SVG; the numbers are also in the CSV, and the notes are listed under the chart for everyone.
 */
export function ClicksChart({
  points,
  notes,
  label,
  pointLabel,
}: {
  points: DayPoint[];
  notes: ChartNote[];
  label: string;
  pointLabel: (p: DayPoint) => string;
}) {
  const W = 600;
  const H = 160;
  const pad = 8;
  const max = Math.max(1, ...points.map((p) => p.clicks));
  const x = (i: number) => (points.length < 2 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => H - pad - (v / max) * (H - 2 * pad);
  const path = points.map(
    (p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.clicks).toFixed(1)}`,
  );
  const index = new Map(points.map((p, i) => [p.date, i]));
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      className="h-40 w-full text-accent-pine"
      data-testid="clicks-chart"
      preserveAspectRatio="none"
    >
      <line x1="0" x2={W} y1={H - 0.5} y2={H - 0.5} className="stroke-border-control" />
      {notes.map((n, k) => {
        const i = index.get(n.date);
        if (i === undefined) return null;
        return (
          <line
            key={`${n.date}-${k}`}
            x1={x(i)}
            x2={x(i)}
            y1="0"
            y2={H}
            strokeDasharray="4 4"
            strokeWidth="1.5"
            className="stroke-accent-clay"
            data-testid="chart-note"
          >
            <title>{`${n.date}: ${n.label}`}</title>
          </line>
        );
      })}
      <path
        d={path.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
      {points.map((p, i) => (
        <circle key={p.date} cx={x(i)} cy={y(p.clicks)} r="6" fill="transparent">
          <title>{pointLabel(p)}</title>
        </circle>
      ))}
    </svg>
  );
}
