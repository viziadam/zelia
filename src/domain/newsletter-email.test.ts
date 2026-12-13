import { describe, expect, it } from 'vitest';
import { renderNewsletterEmail } from './newsletter-email';

const t = (key: string, params: Record<string, string | number> = {}) =>
  `${key}${Object.keys(params).length ? JSON.stringify(params) : ''}`;
const colors = {
  bg: '#fff',
  surface: '#fff',
  text: '#000',
  muted: '#666',
  border: '#ddd',
  accent: '#a50',
};
const base = { locale: 'ro', brand: 'Shop', t, colors };

describe('newsletter e-mails', () => {
  it('the confirmation carries the link as a button and as plain text, without an unsubscribe line', () => {
    const m = renderNewsletterEmail('newsletter_confirm', {
      ...base,
      url: 'https://x.test/c?token=abc',
    });
    expect(m.subject).toBe('subject.newsletter_confirm');
    expect(m.html).toContain('href="https://x.test/c?token=abc"');
    expect(m.text).toContain('https://x.test/c?token=abc');
    expect(m.text).not.toContain('abandoned_cart.unsubscribe');
  });

  it('the reminder lists the products, escapes names and links to unsubscribe', () => {
    const m = renderNewsletterEmail('abandoned_cart', {
      ...base,
      url: 'https://x.test/cos',
      unsubscribeUrl: 'https://x.test/u?token=1.2',
      items: [{ name: 'Geantă <b>"mare"</b>', quantity: 2 }],
    });
    expect(m.html).toContain('Geantă &lt;b&gt;&quot;mare&quot;&lt;/b&gt;');
    expect(m.html).not.toContain('<b>');
    expect(m.html).toContain('href="https://x.test/u?token=1.2"');
    expect(m.text).toContain('- Geantă <b>"mare"</b> abandoned_cart.quantity{"count":2}');
    expect(m.text).toContain('https://x.test/u?token=1.2');
  });
});
