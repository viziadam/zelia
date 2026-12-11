import { isDue } from '@/domain/backup';
import { listBackups, runBackup } from '@/server/backup';
import { latestRates, refreshBnrRates } from '@/server/fx';
import { runForwardingPass } from '@/server/suppliers/forward';

export type JobLog = (msg: string, extra?: Record<string, unknown>) => void;

/** Orders confirmed and not yet forwarded go to the supplier (when automatic forwarding is on). */
export async function forwardingJob(log: JobLog, now = new Date()): Promise<void> {
  const r = await runForwardingPass(now);
  if (r.forwarded || r.failed) log('forwarding pass', r);
}

/**
 * Downloads the BNR reference rates once a day. The BNR publishes on working days around 13:00
 * Bucharest time, so from 12:00 UTC a day without a stored rate is retried (at most every 30 minutes).
 */
let lastRatesAttempt = 0;
const RATES_RETRY_MS = 30 * 60_000;

export async function ratesJob(log: JobLog, now = new Date()): Promise<void> {
  const day = now.getUTCDay();
  if (day === 0 || day === 6 || now.getUTCHours() < 12) return;
  const latest = await latestRates('bnr');
  const today = now.toISOString().slice(0, 10);
  if (latest.eurRon?.date.toISOString().slice(0, 10) === today) return;
  if (now.getTime() - lastRatesAttempt < RATES_RETRY_MS) return;
  lastRatesAttempt = now.getTime();
  const r = await refreshBnrRates();
  log(
    r.ok ? 'bnr rates stored' : 'bnr rates unavailable',
    r.ok ? { date: r.rates.date } : { reason: r.reason },
  );
}

/** A database backup once a day (when the newest one is 24 hours old); a failed attempt is retried after 30 minutes. */
let lastBackupAttempt = 0;
const BACKUP_RETRY_MS = 30 * 60_000;

export async function backupJob(log: JobLog, now = new Date()): Promise<void> {
  const [latest] = await listBackups();
  if (!isDue(latest?.at ?? null, now)) return;
  if (now.getTime() - lastBackupAttempt < BACKUP_RETRY_MS) return;
  lastBackupAttempt = now.getTime();
  const r = await runBackup(now);
  log(
    r.ok ? 'backup written' : 'backup failed',
    r.ok ? { file: r.file.name, bytes: r.file.bytes } : { error: r.error },
  );
}
