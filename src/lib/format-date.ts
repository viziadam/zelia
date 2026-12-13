/** Short calendar date for an ISO "YYYY-MM-DD" (shop-local calendar day), e.g. "joi, 17 dec." */
export function formatShortDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T12:00:00Z`));
}
