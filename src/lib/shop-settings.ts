import type { Bani } from '@/domain/money';

/**
 * Storefront settings. Read from the environment until the admin settings (S1.14) take over;
 * placeholders such as {{BRAND}} are configuration, never invented values.
 */
export function getBrandName(): string {
  return process.env.BRAND_NAME || '{{BRAND}}';
}

export function getFreeShippingThreshold(): Bani {
  const v = Number(process.env.FREE_SHIPPING_THRESHOLD_BANI);
  return Number.isInteger(v) && v > 0 ? v : 30000; // TODO(owner-decision): free shipping threshold (setting in S1.14)
}

/** Public base URL (no trailing slash) for canonical links and structured data. */
export function getSiteUrl(): string {
  return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

/** Calendar used for delivery dates and order cut-off. */
export const SHOP_TIME_ZONE = 'Europe/Bucharest';
