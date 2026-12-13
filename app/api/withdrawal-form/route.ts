import { getTranslations } from 'next-intl/server';
import { withdrawalSampleText } from '@/domain/legal';
import { isLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';

export const dynamic = 'force-dynamic';

/** The downloadable model withdrawal form: seller block, the lawyer's placeholder and the fields to fill in. */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get('locale') ?? 'ro';
  const locale = isLocale(raw) ? raw : 'ro';
  const t = await getTranslations({ locale, namespace: 'withdrawal' });
  const store = await getStoreInfo();
  const text = withdrawalSampleText({
    title: t('sampleTitle'),
    seller: [store.seller.name, store.seller.address, store.contactEmail, store.contactPhone],
    fields: [t('name'), t('email'), t('orderNumber'), t('items'), t('reason')],
  });
  return new Response('﻿' + text, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="withdrawal-form-${locale}.txt"`,
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
