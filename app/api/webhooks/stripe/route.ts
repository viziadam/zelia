import { handlePaymentWebhook } from '@/server/payments/orders';

// Stripe signs the exact raw body, so it is read as text and never parsed before verification.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.text();
  const outcome = await handlePaymentWebhook(body, request.headers.get('stripe-signature'));
  if (outcome === 'invalid_signature') return new Response('Invalid signature', { status: 400 });
  if (outcome === 'unavailable') return new Response('Not available', { status: 404 });
  return Response.json({ received: true });
}
