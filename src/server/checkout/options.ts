import type { PaymentMethodCode } from '@/domain/checkout';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { isCardPaymentEnabled } from '@/server/payments';
import type {
  CheckoutPaymentOption,
  CheckoutShippingOption,
} from '@/components/checkout/checkout-form';

const pick = <T extends { locale: string }>(rows: T[], locale: AppLocale): T | undefined =>
  rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === 'ro');

/** Enabled delivery and payment methods with their names in the shopper's language. */
export async function getCheckoutOptions(locale: AppLocale): Promise<{
  shippingOptions: CheckoutShippingOption[];
  paymentOptions: CheckoutPaymentOption[];
}> {
  const cardEnabled = await isCardPaymentEnabled();
  const [methods, payments] = await Promise.all([
    prisma.shippingMethod.findMany({
      where: { enabled: true },
      orderBy: { position: 'asc' },
      include: { translations: true },
    }),
    prisma.paymentOption.findMany({
      where: { enabled: true },
      orderBy: { position: 'asc' },
      include: { translations: true },
    }),
  ]);
  return {
    shippingOptions: methods.map((m) => ({
      code: m.code,
      name: pick(m.translations, locale)?.name ?? m.code,
      description: pick(m.translations, locale)?.description ?? null,
      priceBani: m.priceBani,
      freeOverBani: m.freeOverBani,
      codFeeBani: m.codFeeBani,
      minDays: m.minDays,
      maxDays: m.maxDays,
    })),
    paymentOptions: payments
      .filter((p) => p.method === 'COD' || (p.method === 'CARD' && cardEnabled))
      .map((p) => ({
        method: p.method as PaymentMethodCode,
        name: pick(p.translations, locale)?.name ?? p.method,
      })),
  };
}
