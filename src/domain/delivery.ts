/**
 * Estimated delivery window (SPEC 4.4): supplier dispatch time + transit days, counted in working
 * days, with an order cut-off time. Pure and timezone-explicit so it is testable without a clock.
 * Dates are ISO "YYYY-MM-DD" strings in the shop's local calendar.
 */

export type DeliveryInput = {
  now: Date;
  /** IANA zone of the shop, e.g. "Europe/Bucharest". */
  timeZone: string;
  /** "HH:MM": orders placed at or after it count as the next working day. */
  cutoffTime: string;
  /** Working days between acceptance and dispatch (supplier handling). */
  handlingDays: number;
  /** Transit working days, shortest and longest. */
  minDays: number;
  maxDays: number;
  /** Non-working days (public holidays), ISO dates. */
  holidays?: readonly string[];
};

export type DeliveryEstimate = {
  /** The working day the order is treated as placed on. */
  acceptedOn: string;
  dispatchOn: string;
  from: string;
  to: string;
};

const DAY_MS = 86_400_000;

const toUtc = (iso: string) => new Date(`${iso}T12:00:00Z`);
const toIso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) =>
  toIso(new Date(toUtc(iso).getTime() + n * DAY_MS));

export function isWorkingDay(iso: string, holidays: readonly string[] = []): boolean {
  const dow = toUtc(iso).getUTCDay();
  return dow !== 0 && dow !== 6 && !holidays.includes(iso);
}

/** Moves forward `n` working days (n = 0 returns the date itself). */
export function addWorkingDays(iso: string, n: number, holidays: readonly string[] = []): string {
  let d = iso;
  let left = Math.max(0, Math.trunc(n));
  while (left > 0) {
    d = addDays(d, 1);
    if (isWorkingDay(d, holidays)) left--;
  }
  return d;
}

/** Local calendar date and minutes since midnight in `timeZone`. */
export function localParts(now: Date, timeZone: string): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export function parseCutoff(cutoff: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(cutoff.trim());
  if (!m) return 12 * 60;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

export function estimateDelivery(input: DeliveryInput): DeliveryEstimate {
  const holidays = input.holidays ?? [];
  const { date, minutes } = localParts(input.now, input.timeZone);
  const beforeCutoff = minutes < parseCutoff(input.cutoffTime);
  const acceptedOn =
    isWorkingDay(date, holidays) && beforeCutoff ? date : addWorkingDays(date, 1, holidays);
  const dispatchOn = addWorkingDays(acceptedOn, input.handlingDays, holidays);
  const from = addWorkingDays(dispatchOn, input.minDays, holidays);
  const to = addWorkingDays(dispatchOn, Math.max(input.minDays, input.maxDays), holidays);
  return { acceptedOn, dispatchOn, from, to };
}
