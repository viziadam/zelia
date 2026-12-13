import { describe, expect, it } from 'vitest';
import { staticPath } from './static-path';

describe('staticPath', () => {
  it('has no prefix for Romanian and a translated path per language', () => {
    expect(staticPath('ro', '/cart')).toBe('/cos');
    expect(staticPath('hu', '/cart')).toBe('/hu/kosar');
    expect(staticPath('en', '/newsletter/confirm')).toBe('/en/newsletter/confirm');
    expect(staticPath('ro', '/newsletter/unsubscribe')).toBe('/newsletter/dezabonare');
  });
});
