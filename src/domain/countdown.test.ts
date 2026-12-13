import { describe, expect, it } from 'vitest';
import { countdownParts } from './countdown';

const now = new Date('2026-12-11T10:00:00Z');

describe('countdownParts', () => {
  it('splits into days, hours and minutes', () => {
    expect(countdownParts(new Date('2026-12-13T00:36:00Z'), now)).toEqual({
      days: 1,
      hours: 14,
      minutes: 36,
    });
  });
  it('rounds seconds down', () => {
    expect(countdownParts(new Date('2026-12-11T10:00:59Z'), now)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
    });
  });
  it('is null when the end has passed or equals now', () => {
    expect(countdownParts(now, now)).toBeNull();
    expect(countdownParts(new Date('2026-12-01T00:00:00Z'), now)).toBeNull();
  });
  it('is null for an invalid date', () => {
    expect(countdownParts(new Date('nope'), now)).toBeNull();
  });
});
