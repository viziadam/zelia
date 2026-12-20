import { escapeHtml } from '@/domain/email-layout';
import { validateWithdrawal, type WithdrawalData, type WithdrawalInput } from '@/domain/legal';
import { decideWithdrawal, type WithdrawalDecision } from '@/domain/withdrawal';
import type { AppLocale } from '@/i18n/routing';
import { changeOrderStatus } from '@/server/admin/orders';
import { prisma } from '@/server/db';
import { sendWithdrawalEmail } from '@/server/email/send-withdrawal-email';
import { resolveMail } from '@/server/email/transport';
import { getStoreInfo } from '@/server/store-settings';

export type WithdrawalResult =
  | { ok: true }
  | { ok: false; code: 'invalid'; errors: Record<string, string> }
  | { ok: false; code: 'send_failed' };

type Source = 'guest' | 'account';
type Outcome = WithdrawalDecision & { moved: boolean };

const lines = (
  d: WithdrawalData,
  locale: string,
  matched: boolean,
  source: Source,
  outcome: Outcome | null,
) => [
  `Order: #${d.orderNumber}${matched ? '' : ' (no order with this number and e-mail was found)'}`,
  `Name: ${d.name}`,
  `E-mail: ${d.email}`,
  `Language: ${locale}`,
  `Source: ${source === 'account' ? 'customer account' : 'online form'}`,
  `Items: ${d.items || '(the whole order)'}`,
  ...(d.reason ? [`Reason: ${d.reason}`] : []),
  ...(outcome
    ? [
        `Result: ${
          outcome.moved
            ? 'the order was moved to "return in progress"'
            : outcome.action === 'already'
              ? 'the order was already returning, refunded or cancelled; nothing changed'
              : 'noted on the order; it has not shipped (or is closed), so handle it by hand'
        }`,
        ...(outcome.late ? ['Note: this is more than 14 days after delivery.'] : []),
      ]
    : []),
];

const asHtml = (ls: string[]) =>
  `<p style="font-family:Arial,sans-serif;font-size:14px;line-height:20px">${ls.map(escapeHtml).join('<br>')}</p>`;

/**
 * Records a withdrawal notice on a real order: decides what it means for the order's status (S4.3),
 * moves a shipped or delivered order to "return in progress", and adds the notice to the timeline.
 */
async function recordWithdrawal(
  order: { id: string; status: string; deliveredAt: Date | null },
  d: WithdrawalData,
  locale: AppLocale,
  source: Source,
): Promise<Outcome> {
  const decision = decideWithdrawal(order, new Date());
  let moved = false;
  if (decision.action === 'start_return') {
    // The state machine allows this from shipped/delivered; a concurrent change just leaves it as a note.
    moved = (await changeOrderStatus(null, order.id, 'RETURN_IN_PROGRESS')).ok;
  }
  await prisma.orderEvent.create({
    data: {
      orderId: order.id,
      type: 'NOTE',
      message: 'withdrawal_requested',
      data: {
        items: d.items,
        reason: d.reason,
        locale,
        source,
        late: decision.late,
        action: moved ? 'start_return' : decision.action,
      },
      actorType: 'customer',
    },
  });
  return { ...decision, moved };
}

/** Tells the shop about the notice (best effort once it is recorded on the order). */
async function notifyShop(
  d: WithdrawalData,
  body: string[],
): Promise<'sent' | 'unavailable' | 'failed'> {
  const store = await getStoreInfo();
  const { transport, from, bcc } = await resolveMail(store.brandName);
  // TODO(owner-decision): the shop's contact e-mail (Settings → Store) receives the withdrawal notices.
  // Without one only the recording mock (development, tests) accepts them; production reports a failure.
  const to =
    store.contactEmail ||
    process.env.CONTACT_EMAIL ||
    (transport?.kind === 'mock' ? 'contact@localhost' : '');
  if (!transport || !to) return 'unavailable';
  try {
    await transport.send({
      to,
      from,
      ...(bcc ? { bcc } : {}),
      subject: `${store.brandName} – withdrawal notice, order #${d.orderNumber}`,
      text: body.join('\n'),
      html: asHtml(body),
    });
    return 'sent';
  } catch {
    return 'failed';
  }
}

/**
 * A customer's withdrawal notice from the public form (order number + e-mail). A matching order is
 * moved on and gets a timeline entry; the shop is told, and the customer gets the confirmation e-mail
 * in their language. The reply never reveals whether the order number and e-mail matched, so the form
 * cannot be used to probe for orders.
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
    select: { id: true, email: true, status: true, deliveredAt: true },
  });
  const matched = !!order && order.email.toLowerCase() === d.email.toLowerCase();
  const outcome = matched && order ? await recordWithdrawal(order, d, locale, 'guest') : null;

  const sent = await notifyShop(d, lines(d, locale, matched, 'guest', outcome));
  // A notice that matched an order is safely recorded; an unmatched one only reaches us by e-mail.
  if (!matched && sent !== 'sent') return { ok: false, code: 'send_failed' };

  await sendWithdrawalEmail({
    to: d.email,
    locale,
    orderNumber: d.orderNumber,
    name: d.name,
    orderId: matched && order ? order.id : null,
  });
  return { ok: true };
}

/**
 * The same notice from a signed-in customer's order page: no e-mail check is needed, the order is the
 * customer's own. `null` when the order is not theirs.
 */
export async function withdrawFromAccountOrder(
  customerId: string,
  publicId: string,
  extra: { items: string; reason: string },
  locale: AppLocale,
): Promise<{ ok: true; moved: boolean } | { ok: false; code: 'not_found' | 'invalid' }> {
  const order = await prisma.order.findFirst({
    where: { customerId, publicId },
    select: {
      id: true,
      number: true,
      email: true,
      status: true,
      deliveredAt: true,
      shipFirstName: true,
      shipLastName: true,
    },
  });
  if (!order) return { ok: false, code: 'not_found' };
  const items = extra.items.trim();
  const reason = extra.reason.trim();
  if (items.length > 1000 || reason.length > 1000) return { ok: false, code: 'invalid' };
  const d: WithdrawalData = {
    name: `${order.shipFirstName} ${order.shipLastName}`.trim(),
    email: order.email,
    orderNumber: order.number,
    items,
    reason,
  };
  const outcome = await recordWithdrawal(order, d, locale, 'account');
  await notifyShop(d, lines(d, locale, true, 'account', outcome));
  await sendWithdrawalEmail({
    to: order.email,
    locale,
    orderNumber: order.number,
    name: order.shipFirstName,
    orderId: order.id,
  });
  return { ok: true, moved: outcome.moved };
}
