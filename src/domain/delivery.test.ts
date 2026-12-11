import { describe, expect, it } from 'vitest';
import {
  addWorkingDays,
  estimateDelivery,
  isWorkingDay,
  localParts,
  parseCutoff,
} from './delivery';

const base = {
  timeZone: 'Europe/Bucharest',
  cutoffTime: '12:00',
  handlingDays: 1,
  minDays: 2,
  maxDays: 4,
};
// 2026-12-11 is a Friday, 2026-12-14 a Monday.

describe('working days', () => {
  it('knows weekends and holidays', () => {
    expect(isWorkingDay('2026-12-11')).toBe(true);
    expect(isWorkingDay('2026-12-12')).toBe(false);
    expect(isWorkingDay('2026-12-13')).toBe(false);
    expect(isWorkingDay('2026-12-14', ['2026-12-14'])).toBe(false);
  });
  it('adds working days across weekends and holidays', () => {
    expect(addWorkingDays('2026-12-11', 1)).toBe('2026-12-14');
    expect(addWorkingDays('2026-12-11', 5)).toBe('2026-12-18');
    expect(addWorkingDays('2026-12-11', 1, ['2026-12-14'])).toBe('2026-12-15');
    expect(addWorkingDays('2026-12-11', 0)).toBe('2026-12-11');
  });
});

describe('localParts', () => {
  it('uses the shop time zone (UTC+2 in winter, +3 in summer)', () => {
    expect(localParts(new Date('2026-12-14T09:30:00Z'), 'Europe/Bucharest')).toEqual({
      date: '2026-12-14',
      minutes: 11 * 60 + 30,
    });
    expect(localParts(new Date('2026-07-14T09:30:00Z'), 'Europe/Bucharest')).toEqual({
      date: '2026-07-14',
      minutes: 12 * 60 + 30,
    });
  });
  it('rolls the date over near midnight', () => {
    expect(localParts(new Date('2026-12-14T22:30:00Z'), 'Europe/Bucharest').date).toBe(
      '2026-12-15',
    );
  });
});

describe('parseCutoff', () => {
  it('parses HH:MM and falls back to 12:00', () => {
    expect(parseCutoff('15:30')).toBe(15 * 60 + 30);
    expect(parseCutoff('9:05')).toBe(9 * 60 + 5);
    expect(parseCutoff('nonsense')).toBe(720);
  });
});

describe('estimateDelivery', () => {
  it('Monday before the cut-off: dispatch Tuesday, deliver Thursday–Monday', () => {
    const e = estimateDelivery({ ...base, now: new Date('2026-12-14T08:00:00Z') }); // 10:00 local
    expect(e).toEqual({
      acceptedOn: '2026-12-14',
      dispatchOn: '2026-12-15',
      from: '2026-12-17',
      to: '2026-12-21',
    });
  });
  it('after the cut-off the order counts as the next working day', () => {
    const e = estimateDelivery({ ...base, now: new Date('2026-12-14T10:30:00Z') }); // 12:30 local
    expect(e.acceptedOn).toBe('2026-12-15');
    expect(e.dispatchOn).toBe('2026-12-16');
  });
  it('exactly at the cut-off is already late', () => {
    const e = estimateDelivery({ ...base, now: new Date('2026-12-14T10:00:00Z') }); // 12:00 local
    expect(e.acceptedOn).toBe('2026-12-15');
  });
  it('Friday afternoon and weekends start on Monday', () => {
    expect(estimateDelivery({ ...base, now: new Date('2026-12-11T14:00:00Z') }).acceptedOn).toBe(
      '2026-12-14',
    );
    expect(estimateDelivery({ ...base, now: new Date('2026-12-12T08:00:00Z') }).acceptedOn).toBe(
      '2026-12-14',
    );
  });
  it('skips holidays', () => {
    const e = estimateDelivery({
      ...base,
      now: new Date('2026-12-14T08:00:00Z'),
      holidays: ['2026-12-15'],
    });
    expect(e.dispatchOn).toBe('2026-12-16');
  });
  it('zero handling dispatches the same working day; max is never before min', () => {
    const e = estimateDelivery({
      ...base,
      handlingDays: 0,
      minDays: 3,
      maxDays: 1,
      now: new Date('2026-12-14T08:00:00Z'),
    });
    expect(e.dispatchOn).toBe('2026-12-14');
    expect(e.from).toBe(e.to);
  });
});
