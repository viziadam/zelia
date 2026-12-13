import { renderAccountEmail, type AccountEmailKind } from '@/domain/account-email';
import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';
import { emailColors, loadEmailTranslator } from './shared';
import { resolveMail } from './transport';

/** Absolute URL for a locale-prefixed path built by the caller (relative to the site root). */
export const absoluteUrl = async (path: string): Promise<string> =>
  (await getStoreInfo()).siteUrl + path;

/**
 * Sends an account e-mail (password reset). Never throws and never logs the link or the address:
 * the link is a credential. Returns whether the transport accepted the message.
 */
export async function sendAccountEmail(
  kind: AccountEmailKind,
  args: { to: string; locale: AppLocale; firstName: string | null; url: string },
): Promise<boolean> {
  const brand = (await getStoreInfo()).brandName;
  const { transport, from, bcc } = await resolveMail(brand);
  if (!transport) {
    console.error(`[email] ${kind} not sent: no e-mail transport configured`);
    return false;
  }
  try {
    const mail = renderAccountEmail(kind, {
      locale: args.locale,
      brand,
      firstName: args.firstName,
      url: args.url,
      t: await loadEmailTranslator(args.locale),
      colors: emailColors,
    });
    await transport.send({
      to: args.to,
      from,
      ...(bcc ? { bcc } : {}),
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
