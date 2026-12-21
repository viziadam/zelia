import { describe, expect, it } from 'vitest';
import {
  buildIndexNowBodies,
  INDEXNOW_LIMIT,
  isValidIndexNowKey,
  listingIndexing,
  normalizeLoggedPath,
  parseIndexingForm,
  parseRemovedProductMode,
  removedProductResponse,
  shouldLogNotFound,
} from './indexing';

describe('listingIndexing', () => {
  it('indexes the base category and numbered pages, each its own canonical', () => {
    expect(listingIndexing({ page: 1, hasRefinement: false, indexable: true })).toEqual({
      index: true,
      canonicalPage: null,
    });
    expect(listingIndexing({ page: 3, hasRefinement: false, indexable: true })).toEqual({
      index: true,
      canonicalPage: 3,
    });
  });
  it('keeps filtered or re-sorted lists out of the index and points them at the base page', () => {
    expect(listingIndexing({ page: 2, hasRefinement: true, indexable: true })).toEqual({
      index: false,
      canonicalPage: null,
    });
  });
  it('never indexes an untranslated language copy', () => {
    expect(listingIndexing({ page: 2, hasRefinement: false, indexable: false })).toEqual({
      index: false,
      canonicalPage: null,
    });
  });
});

describe('removed products', () => {
  it('defaults to a redirect and only "gone" gives 410', () => {
    expect(parseRemovedProductMode(undefined)).toBe('redirect');
    expect(parseRemovedProductMode('nonsense')).toBe('redirect');
    expect(parseRemovedProductMode('gone')).toBe('gone');
  });
  it('301 to the category, home when there is none, or 410', () => {
    expect(removedProductResponse('redirect', '/genti', '/')).toEqual({
      status: 301,
      to: '/genti',
    });
    expect(removedProductResponse('redirect', null, '/hu')).toEqual({ status: 301, to: '/hu' });
    expect(removedProductResponse('gone', '/genti', '/')).toEqual({ status: 410 });
  });
});

describe('shouldLogNotFound', () => {
  it('logs real page addresses', () => {
    expect(shouldLogNotFound('/p/vechi-produs')).toBe(true);
    expect(shouldLogNotFound('/hu/taskak')).toBe(true);
  });
  it('skips scanner noise, assets, private areas and absurd paths', () => {
    for (const p of [
      '/wp-login.php',
      '/wp-admin/x',
      '/.env',
      '/favicon.ico',
      '/images/a.png',
      '/admin/x',
      '/api/y',
      '/_next/z',
      '/phpmyadmin',
      `/${'a'.repeat(400)}`,
      'no-slash',
    ]) {
      expect(shouldLogNotFound(p), p).toBe(false);
    }
  });
});

describe('normalizeLoggedPath', () => {
  it('drops query, fragment and trailing slashes', () => {
    expect(normalizeLoggedPath('/a/b/?x=1#y')).toBe('/a/b');
    expect(normalizeLoggedPath('/')).toBe('/');
  });
});

describe('IndexNow', () => {
  it('keeps only URLs of the host, deduplicated, with the key location', () => {
    const bodies = buildIndexNowBodies({
      host: 'shop.ro',
      key: 'abcdef12',
      keyLocation: 'https://shop.ro/abcdef12.txt',
      urls: ['https://shop.ro/a', 'https://shop.ro/a', 'https://other.ro/b', 'not a url'],
    });
    expect(bodies).toEqual([
      {
        host: 'shop.ro',
        key: 'abcdef12',
        keyLocation: 'https://shop.ro/abcdef12.txt',
        urlList: ['https://shop.ro/a'],
      },
    ]);
  });
  it('splits at the 10,000 URL limit and sends nothing for an empty list', () => {
    const urls = Array.from({ length: INDEXNOW_LIMIT + 1 }, (_, i) => `https://shop.ro/p/${i}`);
    expect(buildIndexNowBodies({ host: 'shop.ro', key: 'abcdef12', urls })).toHaveLength(2);
    expect(buildIndexNowBodies({ host: 'shop.ro', key: 'abcdef12', urls: [] })).toEqual([]);
  });
  it('validates the key format', () => {
    expect(isValidIndexNowKey('abcdef12')).toBe(true);
    expect(isValidIndexNowKey('short')).toBe(false);
    expect(isValidIndexNowKey('has space in it')).toBe(false);
  });
});

describe('parseIndexingForm', () => {
  it('accepts the two modes and an empty or valid key', () => {
    expect(parseIndexingForm({ removedProducts: 'gone', indexNowKey: ' abcdef12 ' })).toEqual({
      ok: true,
      data: { removedProducts: 'gone', indexNowKey: 'abcdef12' },
    });
    expect(parseIndexingForm({ removedProducts: 'redirect', indexNowKey: '' }).ok).toBe(true);
  });
  it('rejects unknown modes and malformed keys', () => {
    const r = parseIndexingForm({ removedProducts: 'x', indexNowKey: 'no good!' });
    expect(r).toEqual({
      ok: false,
      errors: { removedProducts: 'invalid', indexNowKey: 'invalid' },
    });
  });
});
