import { renderAccountEmail, type AccountEmailKind } from '@/domain/account-email';
import type { AppLocale } from '@/i18n/routing';
import { getBrandName, getSiteUrl } from '@/lib/shop-settings';
import { emailColors, emailTranslator } from './shared';
import { getEmailTransport, getMailFrom } from './transport';

/** Absolute URL for a locale-prefixed path built by the caller (relative to the site root). */
export const absoluteUrl = (path: string): string => getSiteUrl() + path;

/**
 * Sends an account e-mail (password reset). Never throws and never logs the link or the address:
 * the link is a credential. Returns whether the transport accepted the message.
 */
export async function sendAccountEmail(
  kind: AccountEmailKind,
  args: { to: string; locale: AppLocale; firstName: string | null; url: string },
): Promise<boolean> {
  const transport = getEmailTransport();
  if (!transport) {
    console.error(`[email] ${kind} not sent: no e-mail transport configured`);
    return false;
  }
  try {
    const brand = getBrandName();
    const mail = renderAccountEmail(kind, {
      locale: args.locale,
      brand,
      firstName: args.firstName,
      url: args.url,
      t: emailTranslator(args.locale),
      colors: emailColors,
    });
    await transport.send({
      to: args.to,
      from: getMailFrom(brand),
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    });
    return true;
  } catch (err) {
    console.error(`[email] ${kind} failed:`, err instanceof Error ? err.message : 'unknown error');
    return false;
  }
}
