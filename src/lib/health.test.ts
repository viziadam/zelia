import { describe, expect, it } from 'vitest';
import { buildHealth } from './health';

describe('buildHealth', () => {
  it('reports ok with an ISO timestamp', () => {
    const h = buildHealth(new Date('2026-12-11T10:00:00Z'));
    expect(h).toEqual({ status: 'ok', service: 'shop', time: '2026-12-11T10:00:00.000Z' });
  });
});
