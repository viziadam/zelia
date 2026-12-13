import { describe, expect, it } from 'vitest';
import en from '../../messages/email/en.json';
import hu from '../../messages/email/hu.json';
import ro from '../../messages/email/ro.json';
import { renderAccountEmail } from './account-email';

const cat = { ro, hu, en } as const;
const get = (o: unknown, path: string): string => {
  const v = path.split('.').reduce<unknown>((a, k) => (a as Record<string, unknown>)?.[k], o);
  if (typeof v !== 'string') throw new Error(`missing ${path}`);
  return v;
};
const render = (locale: 'ro' | 'hu' | 'en', url: string, firstName: string | null = 'Ana') =>
  renderAccountEmail('password_reset', {
    locale,
    brand: 'Shop',
    firstName,
    url,
    t: (k, p = {}) =>
      get(cat[locale], k).replace(/\{(\w+)\}/g, (_, n: string) => String(p[n] ?? '')),
    colors: {
      bg: '#fff',
      surface: '#fff',
      text: '#000',
      muted: '#666',
      border: '#ddd',
      accent: '#a00',
    },
  });

describe('password reset e-mail', () => {
  it.each(['ro', 'hu', 'en'] as const)('contains the one-time link in %s', (locale) => {
    const url = 'https://shop.test/cont/resetare-parola?token=abc_DEF-123';
    const mail = render(locale, url);
    expect(mail.subject.length).toBeGreaterThan(5);
    expect(mail.html).toContain(`href="${url}"`);
    expect(mail.text).toContain(url);
    expect(mail.html).toContain(`lang="${locale}"`);
  });

  it('greets by name, or neutrally without one', () => {
    expect(render('ro', 'https://x.test/a').text).toMatch(/^Bună, Ana!/);
    expect(render('ro', 'https://x.test/a', null).text).toMatch(/^Bună!/);
  });

  it('escapes the link and the name in HTML', () => {
    const mail = render('en', 'https://x.test/a?x="><script>', '<b>');
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).not.toContain('<b>');
  });
});
