import { renderAccountEmail } from '@/domain/account-email';
import type { EmailTemplateKind } from '@/domain/content';
import { renderInvoiceEmail } from '@/domain/invoice-email';
import { renderNewsletterEmail } from '@/domain/newsletter-email';
import { renderOrderEmail, type OrderEmailData } from '@/domain/order-email';
import { renderWithdrawalEmail } from '@/domain/withdrawal-email';
import { renderReviewRequestEmail } from '@/domain/review-email';
import type { AppLocale } from '@/i18n/routing';
import { emailColors } from '@/server/email/shared';
import { emailTranslator } from '@/server/email/translator';
import { getReturnsInfo, getStoreInfo } from '@/server/store-settings';

export type EmailPreview = { subject: string; preheader: string; html: string; text: string };

const SAMPLE_ORDER = (locale: AppLocale): OrderEmailData => ({
  locale,
  number: 10042,
  firstName: 'Maria',
  paymentMethod: 'COD',
  paid: false,
  items: [
    { name: 'Geantă de umăr Lina', variantLabel: 'Negru', quantity: 1, lineTotalBani: 24900 },
    {
      name: 'Geantă cosmetică de călătorie',
      variantLabel: null,
      quantity: 2,
      lineTotalBani: 11800,
    },
  ],
  subtotalBani: 36700,
  discountBani: 0,
  shippingBani: 1500,
  codFeeBani: 500,
  totalBani: 38700,
  vatNote: '',
  addressLines: ['Maria Popescu', 'Strada Exemplu 1', '400001 Cluj-Napoca, Cluj'],
  expectedDeliveryDate: '2030-01-15',
  carrier: 'GLS',
  trackingNumber: 'SAMPLE123456',
  trackingUrl: 'https://example.com/track/SAMPLE123456',
});

/**
 * Renders one e-mail with sample data in a language. `draft` holds texts not saved yet (`key → value`),
 * so the editor shows what the e-mail will look like before the admin saves.
 */
export async function renderEmailPreview(
  kind: EmailTemplateKind,
  locale: AppLocale,
  draft: Record<string, string>,
): Promise<EmailPreview> {
  const { brandName: brand, siteUrl } = await getStoreInfo();
  const t = emailTranslator(locale, draft);
  const colors = emailColors;
  const url = `${siteUrl}/sample-link`;
  const preheader = t(`preheader.${kind}`);
  switch (kind) {
    case 'order_confirmation':
    case 'order_shipped':
    case 'order_cancelled': {
      const m = renderOrderEmail(kind, SAMPLE_ORDER(locale), {
        brand,
        withdrawalFormUrl: `${siteUrl}/sample-withdrawal`,
        returnsUrl: `${siteUrl}/sample-returns`,
        t,
        formatDate: (iso) =>
          new Intl.DateTimeFormat(locale, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          }).format(new Date(`${iso}T12:00:00Z`)),
        colors,
      });
      return m;
    }
    case 'password_reset': {
      const m = renderAccountEmail('password_reset', {
        locale,
        brand,
        firstName: 'Maria',
        url,
        t,
        colors,
      });
      return { ...m, preheader };
    }
    case 'newsletter_confirm':
    case 'abandoned_cart': {
      const m = renderNewsletterEmail(kind, {
        locale,
        brand,
        url,
        unsubscribeUrl: `${siteUrl}/sample-unsubscribe`,
        items: [
          { name: 'Geantă de umăr Lina', quantity: 1 },
          { name: 'Geantă cosmetică de călătorie', quantity: 2 },
        ],
        t,
        colors,
      });
      return { ...m, preheader };
    }
    case 'review_request': {
      const m = renderReviewRequestEmail({
        locale,
        brand,
        firstName: 'Maria',
        items: [
          { name: 'Geantă de umăr Lina', url },
          { name: 'Geantă cosmetică de călătorie', url },
        ],
        t,
        colors,
      });
      return { ...m, preheader };
    }
    case 'withdrawal_received': {
      const info = await getReturnsInfo(locale);
      const m = renderWithdrawalEmail({
        locale,
        brand,
        orderNumber: 10042,
        name: 'Maria',
        returnAddress: info.address || 'Strada Exemplu 1\n1000 Budapest',
        instructions: info.instructions,
        costBearer: info.costBearer,
        t,
        colors,
      });
      return { ...m, preheader };
    }
    case 'invoice': {
      const m = renderInvoiceEmail({
        locale,
        brand,
        orderNumber: 10042,
        firstName: 'Maria',
        invoiceNumber: 'SAMPLE-0001',
        hasPdf: true,
        t,
        colors,
      });
      return { ...m, preheader };
    }
  }
}
