import { describe, expect, it } from 'vitest';
import { decimalToBani, ga4Range, normalizeGa4Rows } from './ga4';

const row = (date: string, group: string, landing: string, m: string[]) => ({
  dimensionValues: [{ value: date }, { value: group }, { value: landing }],
  metricValues: m.map((value) => ({ value })),
});

describe('decimalToBani', () => {
  it('converts decimals exactly', () => {
    expect(decimalToBani('1234.56')).toBe(123456);
    expect(decimalToBani('0.1')).toBe(10);
    expect(decimalToBani('0')).toBe(0);
    expect(decimalToBani('19.995')).toBe(2000);
    expect(decimalToBani('-5.5')).toBe(-550);
    expect(decimalToBani('abc')).toBeNull();
    expect(decimalToBani('1e3')).toBeNull();
  });
});

describe('normalizeGa4Rows', () => {
  it('turns one report row into five metric rows with integers, channel and locale', () => {
    const rows = normalizeGa4Rows([
      row('20261201', 'Organic Search', '/hu/taskak', ['10', '8', '6', '1', '249.90']),
    ]);
    expect(rows).toHaveLength(5);
    const by = Object.fromEntries(rows.map((r) => [r.metric, r.value]));
    expect(by).toEqual({
      sessions: 10,
      users: 8,
      engagedSessions: 6,
      purchases: 1,
      revenueBani: 24990,
    });
    expect(rows[0]).toMatchObject({
      date: '2026-12-01',
      dims: { channel: 'organic', landing: '/hu/taskak' },
      dimsKey: 'channel=organic|landing=/hu/taskak',
      locale: 'hu',
    });
  });
  it('sums groups that map to the same channel and keeps "(not set)" without a locale', () => {
    const rows = normalizeGa4Rows([
      row('20261201', 'Paid Search', '/', ['4', '3', '2', '0', '0']),
      row('20261201', 'Paid Social', '/', ['6', '5', '3', '1', '10.50']),
      row('20261201', 'Direct', '(not set)', ['1', '1', '0', '0', '0']),
    ]);
    const paid = rows.filter((r) => r.dims.channel === 'paid');
    expect(paid.find((r) => r.metric === 'sessions')!.value).toBe(10);
    expect(paid.find((r) => r.metric === 'revenueBani')!.value).toBe(1050);
    expect(rows.find((r) => r.dims.landing === '(not set)')!.locale).toBeNull();
  });
  it('skips malformed rows', () => {
    expect(
      normalizeGa4Rows([
        row('2026-12-01', 'Direct', '/', ['1', '1', '1', '0', '0']),
        row('20261201', 'Direct', '/', ['x', '1', '1', '0', '0']),
        row('20261201', 'Direct', '/', ['1', '1']),
        { dimensionValues: [], metricValues: [] },
      ]),
    ).toEqual([]);
  });
});

describe('ga4Range', () => {
  const now = new Date('2026-12-20T03:00:00Z');
  it('is 90 days ending yesterday on the first run', () => {
    expect(ga4Range({ now, cursor: null })).toEqual({ start: '2026-09-21', end: '2026-12-19' });
  });
  it('re-fetches the last three days and continues', () => {
    expect(ga4Range({ now, cursor: '2026-12-17' })).toEqual({
      start: '2026-12-15',
      end: '2026-12-19',
    });
    expect(ga4Range({ now, cursor: '2026-12-19' })).toEqual({
      start: '2026-12-17',
      end: '2026-12-19',
    });
  });
  it('has nothing to do when the cursor is ahead of the overlap window', () => {
    expect(ga4Range({ now, cursor: '2026-12-25', overlapDays: 1 })).toBeNull();
  });
});
