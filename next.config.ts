import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // 4 MB: the product CSV import posts the file to a server action.
  experimental: {
    authInterrupts: true,
    serverActions: { bodySizeLimit: '4mb' },
    // Tailwind CSS is small (~9 kB gzipped): inlined, it no longer blocks the first render (Lighthouse).
    inlineCss: true,
  },
};

export default withNextIntl(config);
