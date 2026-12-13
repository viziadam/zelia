import { describe, expect, it } from 'vitest';
import { validateTracking } from './order-tracking';

describe('validateTracking', () => {
  it('accepts a number with optional carrier and link, trimming them', () => {
    expect(
      validateTracking({
        trackingNumber: ' AWB123 ',
        carrier: ' Fan Courier ',
        trackingUrl: ' https://t.example/AWB123 ',
      }),
    ).toEqual({
      errors: {},
      data: {
        trackingNumber: 'AWB123',
        carrier: 'Fan Courier',
        trackingUrl: 'https://t.example/AWB123',
      },
    });
    expect(validateTracking({ trackingNumber: 'X1', carrier: '', trackingUrl: '' }).data).toEqual({
      trackingNumber: 'X1',
      carrier: null,
      trackingUrl: null,
    });
  });
  it('requires the number', () => {
    expect(validateTracking({ trackingNumber: '  ', carrier: '', trackingUrl: '' })).toEqual({
      errors: { trackingNumber: 'required' },
      data: null,
    });
  });
  it('limits lengths and refuses control characters', () => {
    expect(
      validateTracking({ trackingNumber: 'x'.repeat(61), carrier: '', trackingUrl: '' }).errors
        .trackingNumber,
    ).toBe('too_long');
    expect(
      validateTracking({ trackingNumber: 'AB\nCD', carrier: '', trackingUrl: '' }).errors
        .trackingNumber,
    ).toBe('invalid');
    expect(
      validateTracking({ trackingNumber: 'A', carrier: 'c'.repeat(61), trackingUrl: '' }).errors
        .carrier,
    ).toBe('too_long');
  });
  it('accepts only http(s) links, so a javascript: link can never reach the customer e-mail', () => {
    for (const bad of ['javascript:alert(1)', 'ftp://x.example/a', 'not a url', 'data:text/html,x'])
      expect(
        validateTracking({ trackingNumber: 'A', carrier: '', trackingUrl: bad }).errors.trackingUrl,
      ).toBe('invalid');
    expect(
      validateTracking({ trackingNumber: 'A', carrier: '', trackingUrl: 'http://x.example/' }).data,
    ).not.toBeNull();
    expect(
      validateTracking({
        trackingNumber: 'A',
        carrier: '',
        trackingUrl: 'https://x.example/' + 'a'.repeat(400),
      }).errors.trackingUrl,
    ).toBe('too_long');
  });
});
