import { describe, expect, it } from 'vitest';
import { emailTranslator } from './translator';

describe('emailTranslator', () => {
  it('reads the catalogue of the language and fills the variables', () => {
    expect(emailTranslator('ro')('subject.order_confirmation', { number: 7 })).toBe(
      'Comanda ta nr. 7 a fost primită',
    );
    expect(emailTranslator('en')('greeting', { name: 'Ana' })).toContain('Ana');
  });

  it('prefers the texts the admin edited and still fills the variables', () => {
    const t = emailTranslator('hu', { 'subject.order_confirmation': 'Köszi! Rendelés {number}' });
    expect(t('subject.order_confirmation', { number: 42 })).toBe('Köszi! Rendelés 42');
    expect(t('subject.order_shipped', { number: 42 })).not.toContain('Köszi');
  });

  it('returns the key for a text that does not exist, and empty text for a missing variable', () => {
    expect(emailTranslator('ro')('nope.nothing')).toBe('nope.nothing');
    expect(emailTranslator('ro', { greeting: 'Hi {name}!' })('greeting')).toBe('Hi !');
  });
});
