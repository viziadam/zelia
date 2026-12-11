import { describe, expect, it } from 'vitest';
import {
  CONSENT_DEFAULT,
  LEGAL_PLACEHOLDER,
  consentModeState,
  cookieConsentEntries,
  parseConsentRequest,
  sanitizePageHtml,
  trackingAllowed,
  validateWithdrawal,
  withdrawalSampleText,
} from './legal';
import { validateTrackingForm } from './settings-form';

describe('sanitizePageHtml', () => {
  it('keeps the placeholder paragraph and simple formatting', () => {
    expect(sanitizePageHtml('<p><em>Notice</em></p><p>[JOGÁSZ TÖLTI KI]</p>')).toBe(
      '<p><em>Notice</em></p><p>[JOGÁSZ TÖLTI KI]</p>',
    );
    expect(sanitizePageHtml('<h2>T</h2><ul><li>a<br>b</li></ul>')).toBe(
      '<h2>T</h2><ul><li>a<br>b</li></ul>',
    );
  });
  it('removes scripts with their content, handlers and unknown tags', () => {
    expect(
      sanitizePageHtml('<p onclick="x()">hi</p><script>alert(1)</script><img src=x onerror=y>'),
    ).toBe('<p>hi</p>');
    expect(sanitizePageHtml('<div><span>text</span></div>')).toBe('text');
    expect(sanitizePageHtml('<style>p{}</style>ok')).toBe('ok');
  });
  it('allows safe links only and adds rel', () => {
    expect(sanitizePageHtml('<a href="https://x.ro/a?b=1&c=2" target="_blank">x</a>')).toBe(
      '<a href="https://x.ro/a?b=1&amp;c=2" rel="noopener noreferrer">x</a>',
    );
    expect(sanitizePageHtml('<a href="/pagini/contact">c</a>')).toContain('href="/pagini/contact"');
    expect(sanitizePageHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(sanitizePageHtml('<a href="//evil.example">x</a>')).toBe('<a>x</a>');
    expect(sanitizePageHtml('<a href="data:text/html,x">x</a>')).toBe('<a>x</a>');
  });
  it('escapes stray markup in text and closes unbalanced tags', () => {
    expect(sanitizePageHtml('1 < 2 & 3 &amp; 4')).toBe('1 &lt; 2 &amp; 3 &amp; 4');
    expect(sanitizePageHtml('<p><strong>open')).toBe('<p><strong>open</strong></p>');
    expect(sanitizePageHtml('text</p>')).toBe('text');
  });
});

describe('consent rules', () => {
  it('denies everything until the visitor chooses', () => {
    expect(trackingAllowed(null, 'statistics')).toBe(false);
    expect(trackingAllowed(undefined, 'marketing')).toBe(false);
    expect(CONSENT_DEFAULT).toEqual({
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
    });
  });
  it('maps the categories to the Consent Mode v2 signals', () => {
    expect(consentModeState({ statistics: true, marketing: false })).toEqual({
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'granted',
    });
    expect(consentModeState({ statistics: false, marketing: true })).toMatchObject({
      ad_storage: 'granted',
      ad_user_data: 'granted',
      ad_personalization: 'granted',
      analytics_storage: 'denied',
    });
  });
  it('logs one row per optional category', () => {
    expect(cookieConsentEntries({ statistics: true, marketing: false })).toEqual([
      { kind: 'COOKIES_STATISTICS', granted: true },
      { kind: 'COOKIES_MARKETING', granted: false },
    ]);
  });
  it('accepts only two booleans in the request', () => {
    expect(parseConsentRequest({ statistics: true, marketing: false })).toEqual({
      statistics: true,
      marketing: false,
    });
    for (const bad of [null, 'x', {}, { statistics: 1, marketing: true }, { statistics: true }])
      expect(parseConsentRequest(bad)).toBeNull();
  });
});

describe('validateWithdrawal', () => {
  const ok = {
    name: ' Ana Popa ',
    email: 'ana@example.ro',
    orderNumber: '#1042',
    items: '',
    reason: '',
  };
  it('accepts a minimal request and normalises it', () => {
    expect(validateWithdrawal(ok)).toEqual({
      ok: true,
      data: { name: 'Ana Popa', email: 'ana@example.ro', orderNumber: 1042, items: '', reason: '' },
    });
  });
  it('reports each problem by field', () => {
    expect(validateWithdrawal({ ...ok, name: '', email: 'x', orderNumber: 'ab' })).toEqual({
      ok: false,
      errors: { name: 'required', email: 'invalid', orderNumber: 'invalid' },
    });
    expect(validateWithdrawal({ ...ok, orderNumber: '' })).toMatchObject({
      errors: { orderNumber: 'required' },
    });
    expect(validateWithdrawal({ ...ok, items: 'x'.repeat(1001) })).toMatchObject({
      errors: { items: 'too_long' },
    });
  });
});

describe('withdrawalSampleText', () => {
  it('has the seller, the lawyer placeholder and a line per field, but no invented legal wording', () => {
    const t = withdrawalSampleText({
      title: 'Formular de retragere',
      seller: ['Seller SRL', '', 'Str. 1'],
      fields: ['Nume', 'Număr comandă'],
    });
    expect(t).toContain('Seller SRL');
    expect(t).toContain(LEGAL_PLACEHOLDER);
    expect(t).toContain('Nume: ____');
    expect(t).not.toContain('\r\n\r\n\r\n');
  });
});

describe('validateTrackingForm', () => {
  it('accepts a GA4 and a Meta Pixel ID, or none', () => {
    expect(validateTrackingForm({ ga4Id: 'g-abc1234xyz', metaPixelId: '123456789012345' })).toEqual(
      {
        errors: {},
        data: { ga4Id: 'G-ABC1234XYZ', metaPixelId: '123456789012345' },
      },
    );
    expect(validateTrackingForm({ ga4Id: '', metaPixelId: '' }).data).toEqual({
      ga4Id: null,
      metaPixelId: null,
    });
  });
  it('rejects anything else, so no markup can reach the script URL', () => {
    expect(validateTrackingForm({ ga4Id: 'UA-1', metaPixelId: 'abc' }).errors).toEqual({
      ga4Id: 'invalid',
      metaPixelId: 'invalid',
    });
    expect(validateTrackingForm({ ga4Id: 'G-1";alert(1)//', metaPixelId: '' }).errors.ga4Id).toBe(
      'invalid',
    );
  });
});
