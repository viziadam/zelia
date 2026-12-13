import { renderNewsletterEmail, type NewsletterEmailKind } from '@/domain/newsletter-email';
import type { AppLocale } from '@/i18n/routing';
import { getStoreInfo } from '@/server/store-settings';
import { emailColors, loadEmailTranslator } from './shared';
import { resolveMail } from './transport';

/**
 * Sends the double opt-in confirmation or the abandoned-cart reminder. Never throws and never logs
 * the address or the links (the confirmation link is a credential). Returns whether the transport
 * accepted the message.
 */
export async function sendNewsletterEmail(
  kind: NewsletterEmailKind,
  args: {
    to: string;
    locale: AppLocale;
    url: string;
    unsubscribeUrl?: string;
    items?: { name: string; quantity: number }[];
  },
): Promise<boolean> {
  const brand = (await getStoreInfo()).brandName;
  const { transport, from } = await resolveMail(brand);
  if (!transport) {
    console.error(`[email] ${kind} not sent: no e-mail transport configured`);
    return false;
  }
  try {
    const mail = renderNewsletterEmail(kind, {
      locale: args.locale,
      brand,
      url: args.url,
      ...(args.unsubscribeUrl ? { unsubscribeUrl: args.unsubscribeUrl } : {}),
      ...(args.items ? { items: args.items } : {}),
      t: await loadEmailTranslator(args.locale),
      colors: emailColors,
    });
    await transport.send({
      to: args.to,
      from,
      // the silent owner copy is for order mail; marketing mail goes to the recipient only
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
