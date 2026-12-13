import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GLS_TRACKING_URL,
  resolveTrackingUrl,
  validateTracking,
  validateTrackingTemplate,
} from './order-tracking';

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

describe('resolveTrackingUrl', () => {
  const tpl = 'https://gls.example/track?match={number}';
  const base = { trackingNumber: '12345678901', carrier: 'GLS', trackingUrl: null };

  it('builds the GLS link from the tracking number', () => {
    expect(resolveTrackingUrl(base, tpl)).toBe('https://gls.example/track?match=12345678901');
  });
  it('treats a missing carrier or a carrier containing GLS as GLS', () => {
    expect(resolveTrackingUrl({ ...base, carrier: null }, tpl)).toContain('match=12345678901');
    expect(resolveTrackingUrl({ ...base, carrier: '' }, tpl)).toContain('match=12345678901');
    expect(resolveTrackingUrl({ ...base, carrier: 'GLS Hungary Futár' }, tpl)).toContain('match=');
  });
  it('prefers a valid explicit link', () => {
    expect(resolveTrackingUrl({ ...base, trackingUrl: 'https://t.example/AWB' }, tpl)).toBe(
      'https://t.example/AWB',
    );
  });
  it('ignores an explicit link that is not http(s)', () => {
    expect(resolveTrackingUrl({ ...base, trackingUrl: 'javascript:alert(1)' }, tpl)).toBe(
      'https://gls.example/track?match=12345678901',
    );
  });
  it('gives no link for another carrier without a link, or without a number', () => {
    expect(resolveTrackingUrl({ ...base, carrier: 'Fan Courier' }, tpl)).toBeNull();
    expect(resolveTrackingUrl({ ...base, trackingNumber: null }, tpl)).toBeNull();
    expect(resolveTrackingUrl({ ...base, trackingNumber: '  ' }, tpl)).toBeNull();
  });
  it('encodes the number so it cannot break out of the link', () => {
    expect(resolveTrackingUrl({ ...base, trackingNumber: 'a b&c#d' }, tpl)).toBe(
      'https://gls.example/track?match=a%20b%26c%23d',
    );
  });
  it('falls back to the default template when none is given', () => {
    expect(resolveTrackingUrl(base)).toBe(
      DEFAULT_GLS_TRACKING_URL.replace('{number}', base.trackingNumber),
    );
  });
});

describe('validateTrackingTemplate', () => {
  it('accepts an https link with one {number}', () => {
    expect(validateTrackingTemplate(' https://gls.example/t?match={number} ')).toEqual({
      ok: true,
      value: 'https://gls.example/t?match={number}',
    });
  });
  it('treats empty as "use the default"', () => {
    expect(validateTrackingTemplate('  ')).toEqual({ ok: true, value: null });
  });
  it('rejects a missing placeholder, http, other schemes, and a repeated placeholder', () => {
    for (const bad of [
      'https://gls.example/t',
      'http://gls.example/t?m={number}',
      'javascript:{number}',
      'https://gls.example/{number}/{number}',
      'not a url {number}',
      `https://gls.example/${'a'.repeat(300)}?m={number}`,
    ])
      expect(validateTrackingTemplate(bad).ok).toBe(false);
  });
});
