import { spawn } from 'node:child_process';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  BACKUP_RETENTION_DAYS,
  backupFileName,
  filesToDelete,
  parseBackupFileName,
} from '@/domain/backup';

export type BackupFile = { name: string; at: Date; bytes: number };

export function backupDir(): string {
  return process.env.BACKUP_DIR || path.join(process.cwd(), 'backups');
}

export async function listBackups(dir = backupDir()): Promise<BackupFile[]> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const files: BackupFile[] = [];
  for (const name of names) {
    const at = parseBackupFileName(name);
    if (at) files.push({ name, at, bytes: (await stat(path.join(dir, name))).size });
  }
  return files.sort((a, b) => b.at.getTime() - a.at.getTime());
}

/** libpq environment from the connection URL: the password never appears in the command line or a log. */
export function pgEnv(databaseUrl: string): Record<string, string> {
  const u = new URL(databaseUrl);
  return {
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
  };
}

export type BackupResult = { ok: true; file: BackupFile } | { ok: false; error: string };

let inFlight: Promise<BackupResult> | null = null;

/**
 * Dumps the database (custom format, restorable with `pg_restore`) into the backup folder: written as
 * `.partial` and renamed when complete, so a half-written file never counts as a backup. Old backups
 * beyond the retention window are removed afterwards (the newest always stays).
 */
export function runBackup(now = new Date(), dir = backupDir()): Promise<BackupResult> {
  inFlight ??= dump(now, dir).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function dump(now: Date, dir: string): Promise<BackupResult> {
  const url = process.env.DATABASE_URL;
  if (!url) return { ok: false, error: 'DATABASE_URL is not set' };
  const name = backupFileName(now);
  const partial = path.join(dir, `${name}.partial`);
  try {
    await mkdir(dir, { recursive: true });
    await new Promise<void>((resolve, reject) => {
      const child = spawn('pg_dump', ['--format=custom', '--no-owner', `--file=${partial}`], {
        env: { ...process.env, ...pgEnv(url) },
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let stderr = '';
      child.stderr.on('data', (c: Buffer) => (stderr = (stderr + c.toString()).slice(-2000)));
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve() : reject(new Error(stderr.trim() || `pg_dump exited with ${code}`)),
      );
    });
    await rename(partial, path.join(dir, name));
    const all = await listBackups(dir);
    for (const old of filesToDelete(
      all.map((f) => f.name),
      now,
      BACKUP_RETENTION_DAYS,
    ))
      await rm(path.join(dir, old), { force: true });
    return { ok: true, file: all.find((f) => f.name === name)! };
  } catch (e) {
    await rm(partial, { force: true }).catch(() => undefined);
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
