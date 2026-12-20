import { renderWithdrawalEmail } from '@/domain/withdrawal-email';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { getReturnsInfo, getStoreInfo } from '@/server/store-settings';
import { emailColors, loadEmailTranslator } from './shared';
import { resolveMail } from './transport';

/**
 * The confirmation of a withdrawal notice, in the customer's language (S4.3). Never throws: the notice
 * is already recorded. For a matched order the outcome is added to its timeline.
 */
export async function sendWithdrawalEmail(args: {
  to: string;
  locale: AppLocale;
  orderNumber: number;
  name: string | null;
  orderId: string | null;
}): Promise<boolean> {
  let status: 'sent' | 'failed' = 'sent';
  let subject = '';
  let detail: string | null = null;
  try {
    const brand = (await getStoreInfo()).brandName;
    const info = await getReturnsInfo(args.locale);
    const { transport, from, bcc } = await resolveMail(brand);
    const mail = renderWithdrawalEmail({
      locale: args.locale,
      brand,
      orderNumber: args.orderNumber,
      name: args.name,
      returnAddress: info.address,
      instructions: info.instructions,
      costBearer: info.costBearer,
      t: await loadEmailTranslator(args.locale),
      colors: emailColors,
    });
    subject = mail.subject;
    if (!transport) {
      status = 'failed';
      detail = 'No e-mail transport configured';
    } else {
      await transport.send({
        to: args.to,
        from,
        ...(bcc ? { bcc } : {}),
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
    }
  } catch (err) {
    status = 'failed';
    detail = err instanceof Error ? err.message.slice(0, 300) : 'Unknown error';
  }
  if (status === 'failed') console.error(`[email] withdrawal_received failed: ${detail}`);
  if (args.orderId) {
    await prisma.orderEvent
      .create({
        data: {
          orderId: args.orderId,
          type: 'EMAIL',
          message: `withdrawal_received:${status}`,
          data: { kind: 'withdrawal_received', status, to: args.to, subject, locale: args.locale },
          actorType: 'system',
        },
      })
      .catch(() => undefined);
  }
  return status === 'sent';
}
