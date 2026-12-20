import { describe, expect, it } from 'vitest';
import type { EmailColors } from './email-layout';
import { renderWithdrawalEmail } from './withdrawal-email';
import { emailTranslator } from '../server/email/translator';

const colors: EmailColors = {
  bg: '#ffffff',
  surface: '#ffffff',
  text: '#000000',
  muted: '#666666',
  border: '#dddddd',
  accent: '#aa5500',
};

const render = (over: Partial<Parameters<typeof renderWithdrawalEmail>[0]> = {}) =>
  renderWithdrawalEmail({
    locale: 'hu',
    brand: 'Shop',
    orderNumber: 1042,
    name: 'Ana',
    returnAddress: 'Str. Exemplu 1\n1000 Budapest',
    instructions: '',
    costBearer: 'CUSTOMER',
    t: emailTranslator('hu'),
    colors,
    ...over,
  });

describe('renderWithdrawalEmail', () => {
  it('confirms receipt, names the order, the 14 days and the return address', () => {
    const m = render();
    expect(m.subject).toContain('1042');
    expect(m.text).toContain('1042');
    expect(m.text).toContain('14 napon belül');
    expect(m.text).toContain('Str. Exemplu 1\n1000 Budapest');
    expect(m.html).toContain('Str. Exemplu 1<br>1000 Budapest');
  });

  it('says who bears the return cost, following the setting', () => {
    expect(render({ costBearer: 'CUSTOMER' }).text).toContain('te viseled');
    expect(render({ costBearer: 'SELLER' }).text).toContain('Shop viseli');
  });

  it('uses the admin instructions, else the default text, and escapes them', () => {
    expect(render({ instructions: 'Küldd <GLS>-sel' }).html).toContain('Küldd &lt;GLS&gt;-sel');
    expect(render().text).toContain('GLS');
  });

  it('leaves out the address block while no address is set', () => {
    const m = render({ returnAddress: '  ' });
    expect(m.text).not.toContain('Visszaküldési cím');
  });

  it('is available in all three languages with the 14-day period', () => {
    for (const locale of ['ro', 'hu', 'en'] as const) {
      const m = render({ locale, t: emailTranslator(locale) });
      expect(m.text, locale).toContain('14');
      expect(m.subject, locale).toContain('1042');
    }
  });
});
