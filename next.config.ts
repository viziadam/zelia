import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

/**
 * Baseline security headers (also set by Caddy in production; the app sends them itself so they hold behind any
 * proxy and are testable). Pages get the full script-CSP with a per-request nonce from `proxy.ts`
 * (`src/domain/csp.ts`); the CSP below only covers what the proxy does not touch (API routes): framing, `<base>`,
 * form targets and plugins.
 */
const SECURITY_HEADERS = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(self)',
  },
  {
    key: 'Content-Security-Policy',
    value: "frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'",
  },
];

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }];
  },
  async rewrites() {
    // IndexNow proves ownership with `/{key}.txt` in the site root (S5.3); the route checks the key.
    return [{ source: '/:key([A-Za-z0-9-]{8,128}).txt', destination: '/api/indexnow/key/:key' }];
  },
  // 4 MB: the product CSV import posts the file to a server action.
  experimental: {
    authInterrupts: true,
    serverActions: { bodySizeLimit: '4mb' },
    // Tailwind CSS is small (~9 kB gzipped): inlined, it no longer blocks the first render (Lighthouse).
    inlineCss: false,
  },
};

export default withNextIntl(config);
