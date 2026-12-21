import { describe, expect, it } from 'vitest';
import { defaultVoice } from './brand-voice';
import {
  charLength,
  checkDiacritics,
  checkInventedAttributes,
  checkLength,
  checkLinks,
  checkPersonalData,
  checkPhrases,
  checkPriceClaims,
  emptyPriceFacts,
  extractAmounts,
  extractMeasures,
  fixFeedback,
  lowScores,
  priceFactsFor,
  runDeterministicChecks,
  type CheckContext,
} from './quality-checks';

const codes = (issues: { code: string }[]) => issues.map((i) => i.code);

describe('checkLength', () => {
  it('applies the limits of SPEC-GROWTH ch. 5 per field', () => {
    expect(codes(checkLength('google_title', 'a'.repeat(61)))).toEqual(['too_long']);
    expect(checkLength('google_title', 'a'.repeat(60))).toEqual([]);
    expect(codes(checkLength('rsa_headline', 'a'.repeat(31)))).toEqual(['too_long']);
    expect(codes(checkLength('rsa_description', 'a'.repeat(91)))).toEqual(['too_long']);
    expect(codes(checkLength('email_subject', 'a'.repeat(61)))).toEqual(['too_long']);
    expect(codes(checkLength('email_preheader', 'a'.repeat(101)))).toEqual(['too_long']);
    expect(codes(checkLength('ig_caption', 'a'.repeat(2201)))).toEqual(['too_long']);
    expect(checkLength('ig_caption', 'a'.repeat(2200))).toEqual([]);
  });
  it('meta descriptions must be 120-160 characters', () => {
    expect(codes(checkLength('meta_description', 'a'.repeat(119)))).toEqual(['too_short']);
    expect(checkLength('meta_description', 'a'.repeat(120))).toEqual([]);
    expect(checkLength('meta_description', 'a'.repeat(160))).toEqual([]);
    expect(codes(checkLength('meta_description', 'a'.repeat(161)))).toEqual(['too_long']);
  });
  it('body text has no length rule; an emoji counts as one character', () => {
    expect(checkLength('body', 'a'.repeat(50_000))).toEqual([]);
    expect(charLength('ab😀')).toBe(3);
    expect(checkLength('rsa_headline', '😀'.repeat(30))).toEqual([]);
  });
  it('ignores surrounding whitespace', () => {
    expect(checkLength('rsa_headline', `  ${'a'.repeat(30)}  `)).toEqual([]);
  });
});

describe('checkDiacritics', () => {
  it('forbids the cedilla forms in Romanian', () => {
    expect(codes(checkDiacritics('ro', 'Geantă pentru călătorii ş.a.'))).toEqual([
      'cedilla_diacritics',
    ]);
    expect(checkDiacritics('ro', 'ţară Şcoală')).toHaveLength(1);
    expect(checkDiacritics('ro', 'ținută și șosete')).toEqual([]);
  });
  it('does not touch the other languages', () => {
    expect(checkDiacritics('hu', 'ş ţ')).toEqual([]);
    expect(checkDiacritics('en', 'ş ţ')).toEqual([]);
  });
});

describe('checkPhrases', () => {
  const voice = { bannedPhrases: ['cel mai bun'], aiCliches: ['în era digitală', 'seamless'] };
  it('finds banned phrases and clichés without case and accent differences', () => {
    expect(codes(checkPhrases('Este CEL MAI BUN rucsac', voice))).toEqual(['banned_phrase']);
    expect(codes(checkPhrases('In era digitala, un rucsac', voice))).toEqual(['ai_cliche']);
    expect(codes(checkPhrases('A seamless trip', voice))).toEqual(['ai_cliche']);
  });
  it('matches whole phrases only and tolerates line breaks inside a phrase', () => {
    expect(checkPhrases('seamlessly', voice)).toEqual([]);
    expect(codes(checkPhrases('cel\nmai   bun', voice))).toEqual(['banned_phrase']);
  });
  it('the default clichés of each language are caught', () => {
    expect(checkPhrases('Descoperă universul', defaultVoice('ro')).length).toBeGreaterThan(0);
    expect(checkPhrases('A tökéletes választás', defaultVoice('hu')).length).toBeGreaterThan(0);
    expect(checkPhrases('Elevate your trip', defaultVoice('en')).length).toBeGreaterThan(0);
  });
  it('empty list entries never match everything', () => {
    expect(checkPhrases('abc', { bannedPhrases: ['', '  '], aiCliches: [] })).toEqual([]);
  });
});

describe('price and percent claims', () => {
  const now = new Date('2026-12-20T10:00:00Z');
  const day = (n: number) => new Date(now.getTime() - n * 86_400_000);
  it('extracts amounts in both currencies', () => {
    expect(extractAmounts('199,99 lei, 250 RON și 12 990 Ft, 1.299 Ft')).toEqual([
      expect.objectContaining({ currency: 'RON', value: 19_999 }),
      expect.objectContaining({ currency: 'RON', value: 25_000 }),
      expect.objectContaining({ currency: 'HUF', value: 12_990 }),
      expect.objectContaining({ currency: 'HUF', value: 1_299 }),
    ]);
  });
  it('a price must be the current price or the Omnibus reference of a product', () => {
    const facts = priceFactsFor(
      'RON',
      [
        { priceBani: 30_000, effectiveFrom: day(60) },
        { priceBani: 24_000, effectiveFrom: day(2) },
      ],
      now,
    );
    expect(checkPriceClaims('Acum 240 lei', facts)).toEqual([]);
    expect(codes(checkPriceClaims('Acum 199 lei', facts))).toEqual(['unverified_price']);
    expect(codes(checkPriceClaims('Doar 240 Ft', facts))).toEqual(['unverified_price']);
  });
  it('a discount percent is allowed only against the 30-day lowest price, rounded down', () => {
    const facts = priceFactsFor(
      'RON',
      [
        { priceBani: 30_000, effectiveFrom: day(60) },
        { priceBani: 24_000, effectiveFrom: day(2) },
      ],
      now,
    );
    expect(facts.percents).toEqual([20]);
    expect(checkPriceClaims('-20% azi', facts)).toEqual([]);
    expect(codes(checkPriceClaims('-30% azi', facts))).toEqual(['unverified_percent']);
    expect(codes(checkPriceClaims('50 % reducere', facts))).toEqual(['unverified_percent']);
  });
  it('a price that was raised and cut back does not give a discount (Omnibus)', () => {
    const facts = priceFactsFor(
      'RON',
      [
        { priceBani: 20_000, effectiveFrom: day(60) },
        { priceBani: 30_000, effectiveFrom: day(20) },
        { priceBani: 24_000, effectiveFrom: day(2) },
      ],
      now,
    );
    expect(facts.percents).toEqual([]);
    expect(codes(checkPriceClaims('-20% azi', facts))).toEqual(['unverified_percent']);
  });
  it('no facts at all: any percent or price is unverified, plain text passes', () => {
    expect(checkPriceClaims('Un rucsac bun', emptyPriceFacts())).toEqual([]);
    expect(codes(checkPriceClaims('-10%', emptyPriceFacts()))).toEqual(['unverified_percent']);
  });
  it('a product with no price history adds nothing', () => {
    expect(priceFactsFor('HUF', [], now)).toEqual(emptyPriceFacts());
  });
  it('HUF prices are whole forints', () => {
    const facts = priceFactsFor('HUF', [{ priceBani: 12_990, effectiveFrom: day(5) }], now);
    expect(checkPriceClaims('12 990 Ft', facts)).toEqual([]);
  });
});

describe('checkLinks', () => {
  const rules = { ownHosts: ['zellia.ro'], requireUtm: true };
  it('allows own links with UTM tags', () => {
    expect(
      checkLinks(
        'Vezi https://www.zellia.ro/ro/p/x?utm_source=email&utm_medium=newsletter&utm_campaign=iarna.',
        rules,
      ),
    ).toEqual([]);
  });
  it('flags a missing UTM tag only when required', () => {
    expect(codes(checkLinks('https://zellia.ro/ro/p/x', rules))).toEqual(['missing_utm']);
    expect(checkLinks('https://zellia.ro/ro/p/x', { ...rules, requireUtm: false })).toEqual([]);
  });
  it('flags every foreign domain, including look-alikes', () => {
    expect(codes(checkLinks('https://example.com/x', rules))).toEqual(['external_link']);
    expect(codes(checkLinks('https://zellia.ro.evil.com/x', rules))).toEqual(['external_link']);
    expect(codes(checkLinks('https://evilzellia.ro/x', rules))).toEqual(['external_link']);
  });
  it('text without links is fine', () => {
    expect(checkLinks('no links here', rules)).toEqual([]);
  });
});

describe('checkPersonalData', () => {
  it('finds e-mail addresses, phone numbers, personal ID numbers and IBANs', () => {
    expect(checkPersonalData('Scrie la ion.popescu@example.com')).toHaveLength(1);
    expect(checkPersonalData('Sună la 0722 123 456')).toHaveLength(1);
    expect(checkPersonalData('Hívjon: +36 30 123 4567')).toHaveLength(1);
    expect(checkPersonalData('CNP 1850101123456')).toHaveLength(1);
    expect(checkPersonalData('IBAN RO49AAAA1B31007593840000')).toHaveLength(1);
  });
  it('prices, sizes and links are not personal data', () => {
    expect(checkPersonalData('1 299 999 Ft, 40 x 30 x 20 cm, 3 ani garanție')).toEqual([]);
    expect(
      checkPersonalData('https://zellia.ro/ro/p/x?utm_campaign=2026-12-20&id=1234567890123'),
    ).toEqual([]);
    expect(checkPersonalData('Rucsac impermeabil pentru oraș')).toEqual([]);
  });
});

describe('invented product attributes', () => {
  const facts = {
    text: 'Valiză de cabină, 55 x 40 x 20 cm, 38 L, 2,6 kg, poliester, negru, garanție 3 ani',
  };
  it('extracts sizes, weights and volumes', () => {
    expect(
      extractMeasures('55 x 40 x 20 cm, 38 L, 2,6 kg').map((m) => `${m.value}${m.unit}`),
    ).toEqual(['55cm', '40cm', '20cm', '38l', '2.6kg']);
  });
  it('accepts attributes that are in the facts, in any language and with case endings', () => {
    expect(checkInventedAttributes('Valiză neagră din poliester, 38 litri, 2,6 kg', facts)).toEqual(
      [],
    );
    expect(checkInventedAttributes('Fekete poliészter bőrönd, 55 x 40 x 20 cm', facts)).toEqual([]);
  });
  it('flags a measure that is not in the facts', () => {
    expect(codes(checkInventedAttributes('Volumen 45 L', facts))).toEqual(['invented_attribute']);
    expect(codes(checkInventedAttributes('Cântărește doar 1,8 kg', facts))).toEqual([
      'invented_attribute',
    ]);
    expect(codes(checkInventedAttributes('60 x 40 x 20 cm', facts))).toEqual([
      'invented_attribute',
    ]);
  });
  it('flags a material or a colour that is not in the facts', () => {
    expect(checkInventedAttributes('Din piele naturală', facts)[0]).toMatchObject({
      code: 'invented_attribute',
      detail: 'leather',
    });
    expect(checkInventedAttributes('Disponibilă în roșu', facts)[0]).toMatchObject({
      detail: 'red',
    });
    expect(checkInventedAttributes('A cotton lining', facts)[0]).toMatchObject({
      detail: 'cotton',
    });
  });
  it('"bőrönd" (suitcase) is not "bőr" (leather)', () => {
    expect(checkInventedAttributes('Kabin bőrönd', { text: 'valiză' })).toEqual([]);
  });
  it('text with no attribute claims passes', () => {
    expect(checkInventedAttributes('Ușoară și practică', facts)).toEqual([]);
  });
});

describe('runDeterministicChecks and the editor scores', () => {
  const ctx = (over: Partial<CheckContext> = {}): CheckContext => ({
    field: 'body',
    locale: 'ro',
    voice: defaultVoice('ro'),
    prices: emptyPriceFacts(),
    product: { text: 'Rucsac, poliester, negru, 22 L' },
    links: { ownHosts: ['zellia.ro'], requireUtm: false },
    ...over,
  });
  it('a clean text passes', () => {
    expect(runDeterministicChecks('Rucsac negru din poliester, 22 L.', ctx())).toEqual([]);
  });
  it('collects the issues of every checker', () => {
    const text = 'Rucsac din piele, 30 L, doar 99 lei. Scrie la a@b.ro ţară';
    const c = codes(runDeterministicChecks(text, ctx()));
    expect(c).toEqual(
      expect.arrayContaining([
        'cedilla_diacritics',
        'unverified_price',
        'personal_data',
        'invented_attribute',
      ]),
    );
  });
  it('scores below 4 are low; the feedback lists errors, low scores and notes', () => {
    const scores = { naturalness: 3, brandVoice: 5, clarity: 4, persuasiveness: 2 };
    expect(lowScores(scores)).toEqual(['naturalness', 'persuasiveness']);
    expect(lowScores({ naturalness: 4, brandVoice: 4, clarity: 4, persuasiveness: 5 })).toEqual([]);
    expect(
      fixFeedback(
        [
          { code: 'too_long', severity: 'error', detail: '70/60' },
          { code: 'ai_cliche', severity: 'warning' },
        ],
        scores,
        ['sounds translated'],
      ),
    ).toEqual(['too_long: 70/60', 'naturalness: 3/5', 'persuasiveness: 2/5', 'sounds translated']);
  });
});
