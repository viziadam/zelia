/** Database backup rules (SPEC 10): file names, 30 day retention, "is a new backup due". Pure functions. */

const NAME = /^shop-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})\.dump$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export const BACKUP_RETENTION_DAYS = 30;

const p2 = (n: number) => String(n).padStart(2, '0');

/** `shop-20261211-030405.dump` (UTC), sorts by time. The file is written as `.partial` first and renamed. */
export function backupFileName(d: Date): string {
  return (
    `shop-${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}-` +
    `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}.dump`
  );
}

/** The time in a finished backup's name; null for anything else (partial files, other files, bad dates). */
export function parseBackupFileName(name: string): Date | null {
  const m = NAME.exec(name);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  return backupFileName(date) === name ? date : null;
}

/** Backups older than the retention window, oldest first. The newest backup is never deleted. */
export function filesToDelete(names: string[], now: Date, days = BACKUP_RETENTION_DAYS): string[] {
  const dated = names
    .map((name) => ({ name, at: parseBackupFileName(name) }))
    .filter((x): x is { name: string; at: Date } => x.at !== null)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const newest = dated.at(-1);
  const cutoff = now.getTime() - days * DAY_MS;
  return dated.filter((x) => x !== newest && x.at.getTime() < cutoff).map((x) => x.name);
}

/** A daily backup is due when there is none or the last one is at least 24 hours old. */
export function isDue(last: Date | null, now: Date): boolean {
  return last === null || now.getTime() - last.getTime() >= DAY_MS;
}
