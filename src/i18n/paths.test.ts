import { describe, expect, it } from 'vitest';
import { localizedPath } from './paths';

describe('localizedPath', () => {
  it('has no prefix for Romanian and prefixes hu/en', () => {
    expect(localizedPath('ro', '/')).toBe('/');
    expect(localizedPath('hu', '/')).toBe('/hu');
    expect(localizedPath('en', '/cart')).toBe('/en/cart');
    expect(localizedPath('ro', '/cart')).toBe('/cos');
  });
  it('fills slugs and translates the route segments', () => {
    expect(localizedPath('hu', '/pages/[slug]', { slug: 'kapcsolat' })).toBe(
      '/hu/oldalak/kapcsolat',
    );
    expect(localizedPath('ro', '/p/[slug]', { slug: 'geanta-lina' })).toBe('/p/geanta-lina');
  });
  it('joins category slug paths and encodes unsafe characters', () => {
    expect(localizedPath('en', '/[...path]', { path: ['bags', 'shoulder-bags'] })).toBe(
      '/en/bags/shoulder-bags',
    );
    expect(localizedPath('ro', '/p/[slug]', { slug: 'a b' })).toBe('/p/a%20b');
  });
});
