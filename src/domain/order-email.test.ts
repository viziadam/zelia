import { describe, expect, it } from 'vitest';
import en from '../../messages/email/en.json';
import hu from '../../messages/email/hu.json';
import ro from '../../messages/email/ro.json';
import {
  escapeHtml,
  renderOrderEmail,
  type OrderEmailContext,
  type OrderEmailData,
} from './order-email';

const catalogues = { ro, hu, en } as const;

const lookup = (obj: unknown, path: string): string => {
  const v = path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], obj);
  if (typeof v !== 'string') throw new Error(`missing message ${path}`);
  return v;
};

const ctx = (locale: 'ro' | 'hu' | 'en'): OrderEmailContext => ({
  brand: 'Shop',
  withdrawalFormUrl: 'https://shop.test/pagini/formular-de-retragere',
  returnsUrl: 'https://shop.test/pagini/retur-si-rambursare',
  t: (key, params = {}) =>
    lookup(catalogues[locale], key).replace(/\{(\w+)\}/g, (_, k: string) =>
      String(params[k] ?? ''),
    ),
  formatDate: (iso) => iso,
  colors: {
    bg: '#FAF8F5',
    surface: '#FFFFFF',
    text: '#1E1C1A',
    muted: '#6B645C',
    border: '#E4DED5',
    accent: '#8A3F21',
  },
});

const order = (over: Partial<OrderEmailData> = {}): OrderEmailData => ({
  locale: 'ro',
  number: 1042,
  firstName: 'Ana',
  paymentMethod: 'COD',
  paid: false,
  items: [
    { name: 'Troler <Cabin>', variantLabel: 'Negru', quantity: 2, lineTotalBani: 59998 },
    { name: 'Rucsac', variantLabel: null, quantity: 1, lineTotalBani: 12999 },
  ],
  subtotalBani: 72997,
  discountBani: 0,
  shippingBani: 0,
  codFeeBani: 999,
  totalBani: 73996,
  vatNote: 'Preț fără TVA.',
  addressLines: ['Ana Pop', 'Str. Mare 1', '400001 Cluj-Napoca, Cluj'],
  expectedDeliveryDate: '2026-12-21',
  carrier: null,
  trackingNumber: null,
  trackingUrl: null,
  ...over,
});

describe('renderOrderEmail', () => {
  it.each(['ro', 'hu', 'en'] as const)(
    'confirmation in %s has number, items, totals and withdrawal links',
    (locale) => {
      const mail = renderOrderEmail('order_confirmation', order({ locale }), ctx(locale));
      expect(mail.subject).toContain('1042');
      expect(mail.html).toContain('<html lang="' + locale + '"');
      expect(mail.text).toContain('Rucsac');
      expect(mail.text).toContain('formular-de-retragere');
      expect(mail.html).toContain('href="https://shop.test/pagini/retur-si-rambursare"');
      // COD: the amount payable on delivery is the order total.
      expect(mail.text).toContain(
        locale === 'en' ? 'RON 739.96' : locale === 'hu' ? '739,96 lej' : '739,96 lei',
      );
    },
  );

  it('matches the Romanian confirmation snapshot', () => {
    const mail = renderOrderEmail('order_confirmation', order(), ctx('ro'));
    expect(mail.subject).toBe('Comanda ta nr. 1042 a fost primită');
    expect(mail.text).toMatchInlineSnapshot(`
      "Bună, Ana!

      Am primit comanda ta și o pregătim pentru livrare.

      Plată la livrare: 739,96 lei. Plătești curierului când primești coletul.

      Livrare estimată până la 2026-12-21

      Comanda nr. 1042
      - Troler <Cabin> – Negru (Cantitate: 2) 599,98 lei
      - Rucsac (Cantitate: 1) 129,99 lei
      Subtotal: 729,97 lei
      Livrare: Gratuit
      Taxă ramburs: 9,99 lei
      Total: 739,96 lei

      Preț fără TVA.

      Adresa de livrare
      Ana Pop
      Str. Mare 1
      400001 Cluj-Napoca, Cluj

      Retragere din contract și retur
      Informații despre retur și formularul de retragere:
      Formular de retragere: https://shop.test/pagini/formular-de-retragere
      Retur și rambursare: https://shop.test/pagini/retur-si-rambursare

      -- 
      Primești acest e-mail pentru că ai plasat o comandă la Shop.
      "
    `);
  });

  it('escapes customer-controlled text in HTML', () => {
    const mail = renderOrderEmail(
      'order_confirmation',
      order({ firstName: '<script>x</script>' }),
      ctx('ro'),
    );
    expect(mail.html).not.toContain('<script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('Troler &lt;Cabin&gt;');
  });

  it('card orders: paid confirmation shows no cash-on-delivery text and no COD fee', () => {
    const mail = renderOrderEmail(
      'order_confirmation',
      order({ paymentMethod: 'CARD', paid: true, codFeeBani: 0, totalBani: 72997 }),
      ctx('ro'),
    );
    expect(mail.text).toContain('Plătit cu cardul.');
    expect(mail.text).not.toContain('Plată la livrare');
    expect(mail.text).not.toContain('Taxă ramburs');
  });

  it('shipped mail shows carrier and tracking, and only links http(s) tracking URLs', () => {
    const base = order({ carrier: 'FAN Courier', trackingNumber: 'AWB123' });
    const ok = renderOrderEmail(
      'order_shipped',
      { ...base, trackingUrl: 'https://track.test/AWB123' },
      ctx('en'),
    );
    expect(ok.text).toContain('FAN Courier');
    expect(ok.text).toContain('AWB123');
    expect(ok.html).toContain('href="https://track.test/AWB123"');
    expect(ok.text).not.toContain('formular-de-retragere');
    const bad = renderOrderEmail(
      'order_shipped',
      { ...base, trackingUrl: 'javascript:alert(1)' },
      ctx('en'),
    );
    expect(bad.html).not.toContain('javascript:');
  });

  it('cancelled mail mentions the refund only for card orders', () => {
    const cod = renderOrderEmail('order_cancelled', order(), ctx('hu'));
    const card = renderOrderEmail(
      'order_cancelled',
      order({ paymentMethod: 'CARD', paid: true }),
      ctx('hu'),
    );
    expect(cod.text).not.toContain('bankkártyával fizettél'.slice(0, 12));
    expect(card.text).toContain('bankkártyával');
  });

  it('shows discounts only when there are any', () => {
    expect(renderOrderEmail('order_confirmation', order(), ctx('ro')).text).not.toContain(
      'Reduceri',
    );
    expect(
      renderOrderEmail('order_confirmation', order({ discountBani: 1000 }), ctx('ro')).text,
    ).toContain('Reduceri: -10,00 lei');
  });
});

describe('escapeHtml', () => {
  it('escapes the five special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});
