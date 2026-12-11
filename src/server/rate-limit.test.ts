import { describe, expect, it } from 'vitest';
import { RateLimiter } from './rate-limit';

describe('RateLimiter', () => {
  it('blocks after the limit and recovers when the window passes', () => {
    const rl = new RateLimiter(3, 1000);
    expect([0, 1, 2].map((i) => rl.allow('ip', i))).toEqual([true, true, true]);
    expect(rl.allow('ip', 10)).toBe(false);
    expect(rl.allow('other', 10)).toBe(true);
    expect(rl.allow('ip', 1500)).toBe(true);
  });
});
