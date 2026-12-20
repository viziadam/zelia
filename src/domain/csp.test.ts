import { describe, expect, it } from 'vitest';
import { buildCsp, newNonce } from './csp';

const directive = (csp: string, name: string) =>
  csp
    .split(';')
    .map((d) => d.trim())
    .find((d) => d.startsWith(`${name} `) || d === name) ?? '';

describe('newNonce', () => {
  it('is unpredictable: long, base64 and different every time', () => {
    const a = newNonce();
    const b = newNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/=]{22,}$/);
  });
});

describe('buildCsp', () => {
  const csp = buildCsp({ nonce: 'abc123', dev: false });

  it('allows scripts only with the request nonce (strict-dynamic) and never inline', () => {
    const s = directive(csp, 'script-src');
    expect(s).toContain("'nonce-abc123'");
    expect(s).toContain("'strict-dynamic'");
    expect(s).not.toContain("'unsafe-inline'");
    expect(s).not.toContain("'unsafe-eval'");
    expect(s).not.toContain('*');
  });

  it('keeps the existing protections', () => {
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'self'");
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
    expect(directive(csp, 'base-uri')).toBe("base-uri 'self'");
    expect(directive(csp, 'form-action')).toBe("form-action 'self'");
    expect(directive(csp, 'default-src')).toBe("default-src 'self'");
  });

  it('lets Stripe.js and the consent-gated trackers work', () => {
    expect(directive(csp, 'script-src')).toContain('https://js.stripe.com');
    expect(directive(csp, 'frame-src')).toContain('https://js.stripe.com');
    expect(directive(csp, 'frame-src')).toContain('https://hooks.stripe.com');
    expect(directive(csp, 'connect-src')).toContain('https://api.stripe.com');
    expect(directive(csp, 'connect-src')).toContain('https://*.google-analytics.com');
    expect(directive(csp, 'connect-src')).toContain('https://www.facebook.com');
    expect(directive(csp, 'img-src')).toContain('https://www.facebook.com');
  });

  it('allows eval and websockets only in development', () => {
    const dev = buildCsp({ nonce: 'n', dev: true });
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(dev, 'connect-src')).toContain('ws:');
    expect(directive(csp, 'connect-src')).not.toContain('ws:');
  });

  it('is a single line with no trailing semicolon problems', () => {
    expect(csp).not.toContain('\n');
    expect(csp.endsWith(';')).toBe(false);
  });
});
