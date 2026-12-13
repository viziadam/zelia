import { decidePaymentUpdate, type PaymentResult } from '@/domain/payment';
import { prisma } from '@/server/db';
import { accrueOrderPoints } from '@/server/loyalty';
import { sendOrderEmail } from '@/server/email/send-order-email';
import { getPaymentProvider } from './index';
import { MOCK_CARD_DECLINED, MOCK_CARD_OK, signMockWebhook } from './mock-provider';

const MESSAGES = {
  payment_succeeded: 'Card payment succeeded',
  payment_failed: 'Card payment failed',
  paid_after_cancellation: 'Card payment received after the order was cancelled – refund needed',
} as const;

/** Applies a payment result to an order (found by id or by the provider's intent id). Idempotent. */
export async function applyPaymentResult(
  ref: { orderId?: string | null; intentId?: string | null },
  result: PaymentResult,
): Promise<{ orderId: string; changed: boolean } | null> {
  const where = ref.orderId
    ? { id: ref.orderId }
    : ref.intentId
      ? { stripePaymentIntentId: ref.intentId }
      : null;
  if (!where) return null;

  const applied = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where,
      select: { id: true, status: true, paymentStatus: true, paymentMethod: true },
    });
    if (!order) return null;
    const decision = decidePaymentUpdate(order, result);
    if (!decision) return { orderId: order.id, changed: false };
    // Guard against a concurrent delivery of the same event: only the first update matches.
    const updated = await tx.order.updateMany({
      where: { id: order.id, paymentStatus: order.paymentStatus, status: order.status },
      data: {
        status: decision.status as never,
        paymentStatus: decision.paymentStatus,
        ...(decision.paymentStatus === 'PAID' ? { paidAt: new Date() } : {}),
      },
    });
    if (updated.count === 0) return { orderId: order.id, changed: false };
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        type: 'PAYMENT',
        fromStatus: order.status as never,
        toStatus: decision.status as never,
        message: MESSAGES[decision.note],
        actorType: 'system',
      },
    });
    // The money has arrived: the order's loyalty points are earned (pending until delivery).
    if (decision.note === 'payment_succeeded') await accrueOrderPoints(tx, order.id);
    return { orderId: order.id, changed: true, confirm: decision.note === 'payment_succeeded' };
  });
  if (!applied) return null;
  // The card order is only confirmed to the customer once the money has arrived (never throws).
  if (applied.changed && applied.confirm) {
    await sendOrderEmail({ orderId: applied.orderId }, 'order_confirmation');
  }
  return { orderId: applied.orderId, changed: applied.changed };
}

export type WebhookOutcome = 'ok' | 'invalid_signature' | 'unavailable';

/** Verifies and processes a payment-provider webhook (shared by the HTTP route and the mock). */
export async function handlePaymentWebhook(
  rawBody: string,
  signature: string | null,
): Promise<WebhookOutcome> {
  const provider = await getPaymentProvider();
  if (!provider) return 'unavailable';
  let event;
  try {
    event = provider.verifyWebhook(rawBody, signature);
  } catch {
    return 'invalid_signature';
  }
  if (event.type === 'payment_succeeded' || event.type === 'payment_failed') {
    await applyPaymentResult(
      { orderId: event.orderId, intentId: event.intentId },
      event.type === 'payment_succeeded' ? 'succeeded' : 'failed',
    );
  }
  return 'ok';
}

export type PreparedPayment =
  | { state: 'paid' }
  | { state: 'unavailable' }
  | {
      state: 'pay';
      kind: 'stripe' | 'mock';
      clientSecret: string;
      publishableKey: string | null;
    };

/** Creates (once) or re-uses the provider's payment intent for a card order awaiting payment. */
export async function preparePayment(publicId: string): Promise<PreparedPayment> {
  const provider = await getPaymentProvider();
  const order = await prisma.order.findUnique({ where: { publicId } });
  if (!provider || !order || order.paymentMethod !== 'CARD') return { state: 'unavailable' };
  if (order.paymentStatus === 'PAID') return { state: 'paid' };
  if (order.status !== 'AWAITING_PAYMENT') return { state: 'unavailable' };

  let intentId = order.stripePaymentIntentId;
  let clientSecret: string;
  if (intentId) {
    const intent = await provider.retrieveIntent(intentId);
    if (intent.status === 'succeeded') {
      await applyPaymentResult({ orderId: order.id }, 'succeeded');
      return { state: 'paid' };
    }
    if (!intent.clientSecret) return { state: 'unavailable' };
    clientSecret = intent.clientSecret;
  } else {
    const created = await provider.createIntent({
      orderId: order.id,
      publicId: order.publicId,
      orderNumber: order.number,
      amountBani: order.totalBani,
    });
    intentId = created.id;
    clientSecret = created.clientSecret;
    await prisma.order.update({
      where: { id: order.id },
      data: { stripePaymentIntentId: intentId },
    });
  }
  return {
    state: 'pay',
    kind: provider.kind,
    clientSecret,
    publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || null,
  };
}

/**
 * Development/e2e payment with the mock provider: sends the same signed webhook Stripe would, so the
 * order moves through the real handler. Not available with the real provider.
 */
export async function payWithMock(
  publicId: string,
  cardNumber: string,
): Promise<'paid' | 'declined' | 'unavailable'> {
  const provider = await getPaymentProvider();
  if (provider?.kind !== 'mock') return 'unavailable';
  const order = await prisma.order.findUnique({ where: { publicId } });
  if (!order?.stripePaymentIntentId || order.paymentMethod !== 'CARD') return 'unavailable';
  const digits = cardNumber.replace(/\D/g, '');
  const ok = digits === MOCK_CARD_OK;
  if (!ok && digits !== MOCK_CARD_DECLINED) return 'declined';
  const { payload, signature } = signMockWebhook(
    ok ? 'payment_intent.succeeded' : 'payment_intent.payment_failed',
    order.stripePaymentIntentId,
    order.id,
  );
  await handlePaymentWebhook(payload, signature);
  return ok ? 'paid' : 'declined';
}
