import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const config: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // 4 MB: the product CSV import posts the file to a server action.
  experimental: { authInterrupts: true, serverActions: { bodySizeLimit: '4mb' } },
};

export default withNextIntl(config);
