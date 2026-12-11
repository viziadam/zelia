import { describe, expect, it } from 'vitest';
import { buildHealth } from './health';

describe('buildHealth', () => {
  it('reports ok with an ISO timestamp', () => {
    expect(buildHealth(new Date('2026-12-11T10:00:00Z'))).toEqual({
      status: 'ok',
      service: 'shop',
      time: '2026-12-11T10:00:00.000Z',
      db: 'skipped',
    });
  });
  it('is degraded when the database check fails', () => {
    expect(buildHealth(new Date(0), 'error').status).toBe('degraded');
    expect(buildHealth(new Date(0), 'ok').status).toBe('ok');
  });
});
