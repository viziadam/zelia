export type CountdownParts = { days: number; hours: number; minutes: number };

/** Time left until `endsAt`, in whole days/hours/minutes (rounded down); null once it has passed. */
export function countdownParts(endsAt: Date, now: Date): CountdownParts | null {
  const ms = endsAt.getTime() - now.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const totalMinutes = Math.floor(ms / 60_000);
  return {
    days: Math.floor(totalMinutes / 1440),
    hours: Math.floor((totalMinutes % 1440) / 60),
    minutes: totalMinutes % 60,
  };
}
