import { describe, expect, it } from 'vitest';
import { backupFileName, filesToDelete, isDue, parseBackupFileName } from './backup';

const D = (s: string) => new Date(s);

describe('backup file names', () => {
  it('writes a sortable UTC name and parses it back', () => {
    const name = backupFileName(D('2026-12-11T03:04:05Z'));
    expect(name).toBe('shop-20261211-030405.dump');
    expect(parseBackupFileName(name)).toEqual(D('2026-12-11T03:04:05Z'));
  });
  it('ignores anything that is not a finished backup', () => {
    expect(parseBackupFileName('shop-20261211-030405.dump.partial')).toBeNull();
    expect(parseBackupFileName('notes.txt')).toBeNull();
    expect(parseBackupFileName('shop-20261340-250000.dump')).toBeNull();
  });
});

describe('filesToDelete (30 day retention)', () => {
  const now = D('2026-12-31T12:00:00Z');
  const names = ['20261101-020000', '20261130-120000', '20261201-120000', '20261230-030000'].map(
    (s) => `shop-${s}.dump`,
  );
  it('deletes backups older than the retention window', () => {
    expect(filesToDelete(names, now, 30)).toEqual([names[0], names[1]]);
  });
  it('always keeps the newest backup, even if it is old', () => {
    expect(filesToDelete([names[0]!, names[1]!], now, 30)).toEqual([names[0]]);
    expect(filesToDelete([names[0]!], now, 30)).toEqual([]);
  });
  it('never touches unrelated files', () => {
    expect(filesToDelete(['readme.txt', ...names], now, 30)).not.toContain('readme.txt');
  });
});

describe('isDue', () => {
  const now = D('2026-12-11T12:00:00Z');
  it('is due without any backup or after 24 hours', () => {
    expect(isDue(null, now)).toBe(true);
    expect(isDue(D('2026-12-10T11:59:59Z'), now)).toBe(true);
  });
  it('is not due within 24 hours', () => {
    expect(isDue(D('2026-12-10T12:00:01Z'), now)).toBe(false);
  });
});
