export type HealthStatus = {
  status: 'ok' | 'degraded';
  service: string;
  time: string;
  db: 'ok' | 'error' | 'skipped';
};

export function buildHealth(
  now: Date = new Date(),
  db: HealthStatus['db'] = 'skipped',
): HealthStatus {
  return {
    status: db === 'error' ? 'degraded' : 'ok',
    service: 'shop',
    time: now.toISOString(),
    db,
  };
}
