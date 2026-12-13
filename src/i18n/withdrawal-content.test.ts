import { describe, expect, it } from 'vitest';
import { STATIC_PAGE_KEYS, placeholderBody } from '@/data/static-pages';
import enEmail from '../../messages/email/en.json';
import huEmail from '../../messages/email/hu.json';
import roEmail from '../../messages/email/ro.json';
import enShop from '../../messages/shop/en.json';
import huShop from '../../messages/shop/hu.json';
import roShop from '../../messages/shop/ro.json';

const LOCALES = [
  ['ro', roShop, roEmail],
  ['hu', huShop, huEmail],
  ['en', enShop, enEmail],
] as const;

describe('the right of withdrawal is stated wherever the customer buys or returns (S4.3)', () => {
  for (const [locale, shop, email] of LOCALES) {
    it(`${locale}: checkout, returns pages, product page and e-mail carry the 14-day right and the cost bearer`, () => {
      expect(shop.checkout.withdrawalInfo, 'checkout').toContain('14');
      expect(shop.checkout.withdrawalInfo, 'checkout link').toContain('<returns>');
      expect(shop.withdrawal.periodNote, 'returns page').toContain('14');
      expect(shop.product.shipping.text, 'product page').toContain('14');
      expect(email.withdrawal_received.deadline, 'e-mail deadline').toContain('14');
      for (const text of [
        shop.withdrawal.costCustomer,
        shop.withdrawal.costSeller,
        email.withdrawal_received.costCustomer,
        email.withdrawal_received.costSeller,
      ]) {
        expect(text.length).toBeGreaterThan(10);
      }
      expect(shop.withdrawal.costSeller).toContain('{brand}');
      expect(email.withdrawal_received.costSeller).toContain('{brand}');
      // the order e-mails link to the withdrawal form and the returns information
      expect(email.labels.withdrawalTitle.length).toBeGreaterThan(0);
      expect(email.labels.returnsInfo.length).toBeGreaterThan(0);
    });
  }

  it('the placeholder of the terms, returns and withdrawal pages lists what the lawyer must cover', () => {
    for (const key of ['terms', 'returns', 'withdrawal'] as const) {
      const body = placeholderBody(key);
      expect(body).toContain('[JOGÁSZ TÖLTI KI]');
      expect(body).toContain('elállási jog');
      expect(body).toContain('14 napos határidő');
      expect(body).toContain('költségét viselő fél');
    }
    for (const key of STATIC_PAGE_KEYS.filter(
      (k) => !['terms', 'returns', 'withdrawal'].includes(k),
    )) {
      expect(placeholderBody(key)).toBe('<p>[JOGÁSZ TÖLTI KI]</p>');
    }
  });
});
