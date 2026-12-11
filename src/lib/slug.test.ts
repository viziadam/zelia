import { describe, expect, it } from 'vitest';
import { slugify } from './slug';

describe('slugify', () => {
  it('strips Romanian and Hungarian diacritics', () => {
    expect(slugify('Geantă de umăr Lina')).toBe('geanta-de-umar-lina');
    expect(slugify('Mărime mare')).toBe('marime-mare');
    expect(slugify('Női válltáska – Fekete')).toBe('noi-valltaska-fekete');
    expect(slugify('Ștefan și Țara')).toBe('stefan-si-tara');
    expect(slugify('Hűtőtáska őz')).toBe('hutotaska-oz');
  });
  it('collapses separators and trims', () => {
    expect(slugify('  Set 3 trolere ABS, roți 360°  ')).toBe('set-3-trolere-abs-roti-360');
  });
});
