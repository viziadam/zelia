import { escapeHtml } from '@/domain/email-layout';
import { validateWithdrawal, type WithdrawalData, type WithdrawalInput } from '@/domain/legal';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { resolveMail } from '@/server/email/transport';
import { getStoreInfo } from '@/server/store-settings';

export type WithdrawalResult =
  | { ok: true }
  | { ok: false; code: 'invalid'; errors: Record<string, string> }
  | { ok: false; code: 'send_failed' };

const lines = (d: WithdrawalData, locale: string, matched: boolean) => [
  `Order: #${d.orderNumber}${matched ? '' : ' (no order with this number and e-mail was found)'}`,
  `Name: ${d.name}`,
  `E-mail: ${d.email}`,
  `Language: ${locale}`,
  `Items: ${d.items || '(the whole order)'}`,
  ...(d.reason ? [`Reason: ${d.reason}`] : []),
];

const asHtml = (ls: string[]) =>
  `<p style="font-family:Arial,sans-serif;font-size:14px;line-height:20px">${ls.map(escapeHtml).join('<br>')}</p>`;

/**
 * A customer's withdrawal notice from the public form. It is sent to the shop's contact address
 * (the operator then handles the return in the order), a copy goes to the customer as the
 * acknowledgement, and a matching order gets a timeline entry. The reply never reveals whether the
 * order number and e-mail matched, so the form cannot be used to probe for orders.
 */
export async function submitWithdrawal(
  input: WithdrawalInput,
  locale: AppLocale,
): Promise<WithdrawalResult> {
  const v = validateWithdrawal(input);
  if (!v.ok) return { ok: false, code: 'invalid', errors: v.errors };
  const d = v.data;

  const order = await prisma.order.findUnique({
    where: { number: d.orderNumber },
    select: { id: true, email: true },
  });
  const matched = !!order && order.email.toLowerCase() === d.email.toLowerCase();

  const store = await getStoreInfo();
  const { transport, from, bcc } = await resolveMail(store.brandName);
  // TODO(owner-decision): the shop's contact e-mail (Settings → Store) receives the withdrawal notices.
  // Without one only the recording mock (development, tests) accepts them; production reports a failure.
  const to =
    store.contactEmail ||
    process.env.CONTACT_EMAIL ||
    (transport?.kind === 'mock' ? 'contact@localhost' : '');
  if (!transport || !to) return { ok: false, code: 'send_failed' };

  const body = lines(d, locale, matched);
  try {
    await transport.send({
      to,
      from,
      ...(bcc ? { bcc } : {}),
      subject: `${store.brandName} – withdrawal notice, order #${d.orderNumber}`,
      text: body.join('\n'),
      html: asHtml(body),
    });
  } catch {
    return { ok: false, code: 'send_failed' };
  }
  if (matched && order)
    await prisma.orderEvent.create({
      data: {
        orderId: order.id,
        type: 'NOTE',
        message: 'withdrawal_requested',
        data: { items: d.items, reason: d.reason, locale },
        actorType: 'customer',
      },
    });
  // The acknowledgement to the customer is best effort: the notice itself is already delivered.
  await transport
    .send({
      to: d.email,
      from,
      subject: `${store.brandName} – #${d.orderNumber}`,
      text: body.join('\n'),
      html: asHtml(body),
    })
    .catch(() => undefined);
  return { ok: true };
}
