import { renderReviewRequestEmail } from '@/domain/review-email';
import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';
import { emailColors, loadEmailTranslator } from './shared';
import { resolveMail } from './transport';

/** Sends the review request. Never throws and never logs the address or the signed links. */
export async function sendReviewRequestEmail(args: {
  to: string;
  locale: AppLocale;
  firstName: string | null;
  items: { name: string; url: string }[];
}): Promise<boolean> {
  const brand = (await getStoreInfo()).brandName;
  const { transport, from } = await resolveMail(brand);
  if (!transport) {
    console.error('[email] review_request not sent: no e-mail transport configured');
    return false;
  }
  try {
    const mail = renderReviewRequestEmail({
      locale: args.locale,
      brand,
      firstName: args.firstName,
      items: args.items,
      t: await loadEmailTranslator(args.locale),
      colors: emailColors,
    });
    await transport.send({
      to: args.to,
      from,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    return true;
  } catch (err) {
    console.error(
      '[email] review_request failed:',
      err instanceof Error ? err.message : 'unknown error',
    );
    return false;
  }
}
