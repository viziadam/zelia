import { cache } from 'react';
import { getBrandName, getFreeShippingThreshold, getSiteUrl } from '@/lib/shop-settings';
import { prisma } from '@/server/db';
import { decryptSecret } from '@/server/crypto';
import { asInt, asString, getSettings } from '@/server/settings';
import { LIMITED_STOCK_THRESHOLD } from '@/domain/stock';

/** Keys of every setting the admin edits (S1.14). One place so the form, the readers and the tests agree. */
export const SETTING_KEYS = {
  brandName: 'store.brandName',
  siteUrl: 'store.siteUrl',
  contactEmail: 'store.contactEmail',
  contactPhone: 'store.contactPhone',
  sellerName: 'seller.name',
  sellerAddress: 'seller.address',
  sellerTaxId: 'seller.taxId',
  sellerVatId: 'seller.vatId',
  sellerExId: 'seller.exId',
  sellerEprNumber: 'seller.eprNumber',
  vatMode: 'vat.mode',
  vatRateBps: 'vat.rateBps',
  vatNote: (locale: string) => `vat.note.${locale}`,
  marginPercent: 'pricing.marginPercent',
  minMarginPercent: 'pricing.minMarginPercent',
  rounding: 'pricing.rounding',
  costBasis: 'pricing.costBasis',
  fxSource: 'fx.source',
  fxManualHufRon: 'fx.manual.HUF_RON',
  fxManualEurRon: 'fx.manual.EUR_RON',
  mailHost: 'mail.host',
  mailPort: 'mail.port',
  mailUser: 'mail.user',
  mailPassword: 'mail.password',
  mailFrom: 'mail.from',
  mailBcc: 'mail.bcc',
  stripeSecretKey: 'stripe.secretKey',
  stripeWebhookSecret: 'stripe.webhookSecret',
  holidays: 'delivery.holidays',
  limitedThreshold: 'stock.limitedThreshold',
  trackingGa4: 'tracking.ga4Id',
  trackingMeta: 'tracking.metaPixelId',
  taxEuDistanceEur: 'tax.euDistanceEur',
  taxRoSmeRon: 'tax.roSmeRon',
  taxEuSmeEur: 'tax.euSmeEur',
  taxHufFlat: 'tax.hufFlat',
} as const;
const K = SETTING_KEYS;

export type StoreInfo = {
  brandName: string;
  siteUrl: string;
  contactEmail: string;
  contactPhone: string;
  seller: {
    name: string;
    address: string;
    taxId: string;
    vatId: string;
    exId: string;
    eprNumber: string;
  };
};

/** Brand, domain, contact and seller data: the admin value first, then the environment, then a placeholder. */
export const getStoreInfo = cache(async (): Promise<StoreInfo> => {
  const s = await getSettings([
    K.brandName,
    K.siteUrl,
    K.contactEmail,
    K.contactPhone,
    K.sellerName,
    K.sellerAddress,
    K.sellerTaxId,
    K.sellerVatId,
    K.sellerExId,
    K.sellerEprNumber,
  ]);
  return {
    brandName: asString(s[K.brandName]) || getBrandName(),
    siteUrl: (asString(s[K.siteUrl]) || getSiteUrl()).replace(/\/+$/, ''),
    contactEmail: asString(s[K.contactEmail]),
    contactPhone: asString(s[K.contactPhone]),
    seller: {
      name: asString(s[K.sellerName]),
      address: asString(s[K.sellerAddress]),
      taxId: asString(s[K.sellerTaxId]),
      vatId: asString(s[K.sellerVatId]),
      exId: asString(s[K.sellerExId]),
      eprNumber: asString(s[K.sellerEprNumber]),
    },
  };
});

/** Free-shipping threshold shown in the top bar: the lowest threshold of an enabled method. */
export const getFreeShippingThresholdBani = cache(async (): Promise<number> => {
  const methods = await prisma.shippingMethod.findMany({
    where: { enabled: true, freeOverBani: { not: null } },
    select: { freeOverBani: true },
  });
  const values = methods.map((m) => m.freeOverBani).filter((v): v is number => v !== null);
  return values.length ? Math.min(...values) : getFreeShippingThreshold();
});

/** Public holidays (ISO dates) that do not count as working days in delivery estimates. */
export const getHolidays = cache(async (): Promise<string[]> => {
  const v = (await getSettings([K.holidays]))[K.holidays];
  return Array.isArray(v) ? v.filter((d): d is string => typeof d === 'string') : [];
});

/** At or below this many units a product shows "limited stock". */
export const getLimitedStockThreshold = cache(async (): Promise<number> =>
  asInt((await getSettings([K.limitedThreshold]))[K.limitedThreshold], LIMITED_STOCK_THRESHOLD),
);

/** A stored secret in clear text, or null when it is not set. Never pass the result to the client. */
export async function getSecret(key: string): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row || !row.encrypted || typeof row.value !== 'string') return null;
  try {
    return decryptSecret(row.value);
  } catch {
    console.error(`[settings] secret ${key} could not be decrypted (wrong APP_ENCRYPTION_KEY?)`);
    return null;
  }
}

/** The tracking IDs from the admin settings; empty string = that tracker is off. Not secret (they are public in the page). */
export const getTrackingIds = cache(async (): Promise<{ ga4Id: string; metaPixelId: string }> => {
  const s = await getSettings([K.trackingGa4, K.trackingMeta]);
  return { ga4Id: asString(s[K.trackingGa4]), metaPixelId: asString(s[K.trackingMeta]) };
});
