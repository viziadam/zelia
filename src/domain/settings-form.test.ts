import { describe, expect, it } from 'vitest';
import {
  validateCabinForm,
  validateEmailForm,
  validateMiscForm,
  validatePaymentOptionForm,
  validatePricingForm,
  validateShippingMethodForm,
  validateStoreForm,
  validateStripeForm,
  validateVatForm,
} from './settings-form';

const store = {
  brandName: ' Zelia ',
  siteUrl: 'https://shop.example.ro///',
  contactEmail: 'Info@Example.RO',
  contactPhone: '+40 721 000 111',
  sellerName: 'Nagy Zsolt EV',
  sellerAddress: 'H-1011 Budapest, Fő utca 1.',
  sellerTaxId: 'HU12345678',
  sellerVatId: '',
  sellerExId: 'EX1234',
  sellerEprNumber: '',
};

describe('validateStoreForm', () => {
  it('trims, lower-cases the e-mail and removes trailing slashes of the domain', () => {
    const r = validateStoreForm(store);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({
      brandName: 'Zelia',
      siteUrl: 'https://shop.example.ro',
      contactEmail: 'info@example.ro',
      sellerExId: 'EX1234',
    });
  });
  it('requires the brand, a http(s) domain and the seller identity', () => {
    const r = validateStoreForm({
      ...store,
      brandName: '',
      siteUrl: 'ftp://x',
      sellerName: '',
      sellerAddress: ' ',
      sellerTaxId: '',
    });
    expect(r.data).toBeNull();
    expect(r.errors).toEqual({
      brandName: 'required',
      siteUrl: 'invalid',
      sellerName: 'required',
      sellerAddress: 'required',
      sellerTaxId: 'required',
    });
  });
  it('rejects a bad contact e-mail and over-long values', () => {
    expect(validateStoreForm({ ...store, contactEmail: 'nope' }).errors.contactEmail).toBe(
      'invalid',
    );
    expect(
      validateStoreForm({ ...store, sellerAddress: 'x'.repeat(301) }).errors.sellerAddress,
    ).toBe('too_long');
    expect(validateStoreForm({ ...store, siteUrl: 'https://x.ro/path?q=1' }).errors.siteUrl).toBe(
      'invalid',
    );
  });
});

describe('validateVatForm', () => {
  const vat = {
    mode: 'OSS_RO_21',
    ratePercent: '21',
    noteRo: 'Prețul include TVA 21%.',
    noteHu: '',
    noteEn: '',
  };
  it('turns the percent into basis points', () => {
    expect(validateVatForm(vat).data).toEqual({
      mode: 'OSS_RO_21',
      rateBps: 2100,
      notes: { ro: 'Prețul include TVA 21%.', hu: '', en: '' },
    });
    expect(validateVatForm({ ...vat, ratePercent: '19,5' }).data?.rateBps).toBe(1950);
    expect(validateVatForm({ ...vat, ratePercent: '9.25' }).data?.rateBps).toBe(925);
  });
  it('rejects an unknown mode, a bad or absurd rate, and a zero rate for OSS', () => {
    expect(validateVatForm({ ...vat, mode: 'WHATEVER' }).errors.mode).toBe('invalid');
    for (const bad of ['', 'abc', '-1', '21.999', '31'])
      expect(validateVatForm({ ...vat, ratePercent: bad }).errors.ratePercent).toBeTruthy();
    expect(validateVatForm({ ...vat, ratePercent: '0' }).errors.ratePercent).toBe('out_of_range');
    expect(validateVatForm({ ...vat, mode: 'HU_SUBJECT_EXEMPT', ratePercent: '0' }).errors).toEqual(
      {},
    );
  });
  it('limits the notes', () => {
    expect(validateVatForm({ ...vat, noteHu: 'x'.repeat(501) }).errors.noteHu).toBe('too_long');
  });
});

describe('validatePricingForm', () => {
  const pricing = {
    marginPercent: '45',
    minMarginPercent: '20',
    rounding: '99',
    costBasis: 'gross',
    fxSource: 'BNR',
    manualHufRon: '',
    manualEurRon: '',
  };
  it('accepts the defaults; manual rates are optional while BNR is the source', () => {
    expect(validatePricingForm(pricing).data).toEqual({
      marginPercent: 45,
      minMarginPercent: 20,
      rounding: '99',
      costBasis: 'gross',
      fxSource: 'BNR',
      manualHufRon: null,
      manualEurRon: null,
    });
  });
  it('the minimum margin may not exceed the default margin; both stay below 100', () => {
    expect(
      validatePricingForm({ ...pricing, minMarginPercent: '50' }).errors.minMarginPercent,
    ).toBe('min_above_margin');
    expect(validatePricingForm({ ...pricing, marginPercent: '100' }).errors.marginPercent).toBe(
      'out_of_range',
    );
    expect(validatePricingForm({ ...pricing, marginPercent: 'x' }).errors.marginPercent).toBe(
      'invalid',
    );
  });
  it('manual rates are required (and positive) when the source is manual', () => {
    const manual = { ...pricing, fxSource: 'MANUAL' };
    expect(validatePricingForm(manual).errors).toEqual({
      manualHufRon: 'required',
      manualEurRon: 'required',
    });
    expect(
      validatePricingForm({ ...manual, manualHufRon: '0,0128', manualEurRon: '5,05' }).data,
    ).toMatchObject({
      manualHufRon: 0.0128,
      manualEurRon: 5.05,
    });
    expect(
      validatePricingForm({ ...manual, manualHufRon: '0', manualEurRon: '5' }).errors.manualHufRon,
    ).toBe('out_of_range');
  });
  it('rejects an unknown rounding, cost basis or rate source', () => {
    expect(validatePricingForm({ ...pricing, rounding: '50' }).errors.rounding).toBe('invalid');
    expect(validatePricingForm({ ...pricing, costBasis: 'x' }).errors.costBasis).toBe('invalid');
    expect(validatePricingForm({ ...pricing, fxSource: 'ECB' }).errors.fxSource).toBe('invalid');
  });
});

describe('validateShippingMethodForm', () => {
  const ship = {
    nameRo: 'Curier',
    nameHu: '',
    nameEn: 'Courier',
    descriptionRo: '',
    descriptionHu: '',
    descriptionEn: '',
    price: '19,99',
    freeOver: '300',
    codFee: '9,99',
    minDays: '2',
    maxDays: '4',
    cutoffTime: '12:00',
    handlingDays: '1',
    enabled: true,
  };
  it('converts money to bani and keeps optional fields optional', () => {
    const r = validateShippingMethodForm(ship);
    expect(r.errors).toEqual({});
    expect(r.data).toMatchObject({
      priceBani: 1999,
      freeOverBani: 30000,
      codFeeBani: 999,
      minDays: 2,
      maxDays: 4,
      cutoffTime: '12:00',
      handlingDays: 1,
      enabled: true,
    });
    expect(r.data?.names).toEqual({ ro: 'Curier', hu: null, en: 'Courier' });
    expect(validateShippingMethodForm({ ...ship, freeOver: '', codFee: '' }).data).toMatchObject({
      freeOverBani: null,
      codFeeBani: 0,
    });
  });
  it('checks days, cut-off and the Romanian name', () => {
    expect(validateShippingMethodForm({ ...ship, minDays: '5' }).errors.maxDays).toBe(
      'min_above_max',
    );
    expect(validateShippingMethodForm({ ...ship, cutoffTime: '25:00' }).errors.cutoffTime).toBe(
      'invalid',
    );
    expect(validateShippingMethodForm({ ...ship, nameRo: ' ' }).errors.nameRo).toBe('required');
    expect(validateShippingMethodForm({ ...ship, price: '-3' }).errors.price).toBe('invalid');
    expect(validateShippingMethodForm({ ...ship, handlingDays: '99' }).errors.handlingDays).toBe(
      'out_of_range',
    );
  });
});

describe('validatePaymentOptionForm', () => {
  it('reads the fee and the three names', () => {
    expect(
      validatePaymentOptionForm({
        nameRo: 'Ramburs',
        nameHu: 'Utánvét',
        nameEn: '',
        fee: '9,99',
        enabled: true,
      }).data,
    ).toEqual({ names: { ro: 'Ramburs', hu: 'Utánvét', en: null }, feeBani: 999, enabled: true });
    expect(
      validatePaymentOptionForm({ nameRo: '', nameHu: '', nameEn: '', fee: '', enabled: true })
        .errors.nameRo,
    ).toBe('required');
    expect(
      validatePaymentOptionForm({
        nameRo: 'x',
        nameHu: '',
        nameEn: '',
        fee: '1,2,3',
        enabled: true,
      }).errors.fee,
    ).toBe('invalid');
  });
});

describe('validateCabinForm', () => {
  const row = {
    airline: 'Wizz Air',
    bagType: 'cabină',
    heightCm: '55',
    widthCm: '40',
    depthCm: '23',
    weightKg: '10',
    enabled: true,
  };
  it('accepts a row; weight is optional', () => {
    expect(validateCabinForm(row).data).toEqual({
      airline: 'Wizz Air',
      bagType: 'cabină',
      heightCm: 55,
      widthCm: 40,
      depthCm: 23,
      weightKg: 10,
      enabled: true,
    });
    expect(validateCabinForm({ ...row, weightKg: '' }).data?.weightKg).toBeNull();
    expect(validateCabinForm({ ...row, heightCm: '55,5' }).data?.heightCm).toBe(55.5);
  });
  it('requires airline, type and sane dimensions', () => {
    const r = validateCabinForm({
      ...row,
      airline: '',
      heightCm: '0',
      widthCm: '500',
      depthCm: 'x',
    });
    expect(r.errors).toEqual({
      airline: 'required',
      heightCm: 'out_of_range',
      widthCm: 'out_of_range',
      depthCm: 'invalid',
    });
  });
});

describe('validateEmailForm', () => {
  const mail = {
    host: 'smtp.example.ro',
    port: '587',
    user: 'mailer',
    password: '',
    from: 'Zelia <no-reply@example.ro>',
    bcc: '',
  };
  it('accepts a host, a port and a sender; an empty password means "keep"', () => {
    const r = validateEmailForm(mail);
    expect(r.errors).toEqual({});
    expect(r.data).toEqual({
      host: 'smtp.example.ro',
      port: 587,
      user: 'mailer',
      password: null,
      from: 'Zelia <no-reply@example.ro>',
      bcc: null,
    });
    expect(validateEmailForm({ ...mail, password: 'secret' }).data?.password).toBe('secret');
  });
  it('allows no SMTP host at all (mail then falls back to the environment)', () => {
    expect(
      validateEmailForm({ ...mail, host: '', port: '', user: '', from: '' }).data,
    ).toMatchObject({ host: null, port: null });
  });
  it('refuses bad ports, senders and header injection', () => {
    expect(validateEmailForm({ ...mail, port: '70000' }).errors.port).toBe('out_of_range');
    expect(validateEmailForm({ ...mail, port: 'x' }).errors.port).toBe('invalid');
    expect(validateEmailForm({ ...mail, from: 'not an address' }).errors.from).toBe('invalid');
    expect(validateEmailForm({ ...mail, from: 'a@b.ro\r\nBcc: evil@x.ro' }).errors.from).toBe(
      'invalid',
    );
    expect(validateEmailForm({ ...mail, bcc: 'bad' }).errors.bcc).toBe('invalid');
    expect(validateEmailForm({ ...mail, host: 'bad host!' }).errors.host).toBe('invalid');
  });
});

describe('validateStripeForm', () => {
  it('accepts well-formed keys and keeps the existing one when a field is empty', () => {
    expect(validateStripeForm({ secretKey: '', webhookSecret: '' }).data).toEqual({
      secretKey: null,
      webhookSecret: null,
    });
    expect(
      validateStripeForm({
        secretKey: 'sk_test_' + 'a'.repeat(24),
        webhookSecret: 'whsec_' + 'b'.repeat(24),
      }).errors,
    ).toEqual({});
  });
  it('refuses publishable keys and other junk in the secret field', () => {
    expect(
      validateStripeForm({ secretKey: 'pk_test_' + 'a'.repeat(24), webhookSecret: '' }).errors
        .secretKey,
    ).toBe('invalid');
    expect(validateStripeForm({ secretKey: '', webhookSecret: 'abc' }).errors.webhookSecret).toBe(
      'invalid',
    );
  });
});

describe('validateMiscForm', () => {
  it('parses holidays from lines, commas or spaces, sorted and unique', () => {
    const r = validateMiscForm({
      holidays: '2026-12-25, 2026-12-01\n2026-12-25 2027-01-01',
      limitedThreshold: '3',
      glsTrackingUrl: '',
    });
    expect(r.data).toEqual({
      holidays: ['2026-12-01', '2026-12-25', '2027-01-01'],
      limitedThreshold: 3,
      glsTrackingUrl: null,
    });
  });
  it('rejects impossible dates and thresholds out of range', () => {
    expect(
      validateMiscForm({ holidays: '2026-02-30', limitedThreshold: '3', glsTrackingUrl: '' }).errors
        .holidays,
    ).toBe('invalid');
    expect(
      validateMiscForm({ holidays: 'Christmas', limitedThreshold: '3', glsTrackingUrl: '' }).errors
        .holidays,
    ).toBe('invalid');
    expect(
      validateMiscForm({ holidays: '', limitedThreshold: '-1', glsTrackingUrl: '' }).errors
        .limitedThreshold,
    ).toBe('out_of_range');
    expect(
      validateMiscForm({ holidays: '', limitedThreshold: '3.5', glsTrackingUrl: '' }).errors
        .limitedThreshold,
    ).toBe('invalid');
  });
  it('validates the GLS tracking link template', () => {
    const base = { holidays: '', limitedThreshold: '3' };
    const ok = validateMiscForm({ ...base, glsTrackingUrl: ' https://gls.example/t?m={number} ' });
    expect(ok.data?.glsTrackingUrl).toBe('https://gls.example/t?m={number}');
    expect(validateMiscForm({ ...base, glsTrackingUrl: 'https://gls.example/t' }).errors).toEqual({
      glsTrackingUrl: 'invalid',
    });
  });
});
