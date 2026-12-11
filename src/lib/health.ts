export type HealthStatus = { status: 'ok'; service: string; time: string };

export function buildHealth(now: Date = new Date()): HealthStatus {
  return { status: 'ok', service: 'shop', time: now.toISOString() };
}
