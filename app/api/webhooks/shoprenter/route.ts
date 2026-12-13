import { handleShoprenterWebhook } from '@/server/suppliers/shoprenter-sync';

// Shoprenter calls this address (with our key in the query) when an order is confirmed or changes.
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const outcome = await handleShoprenterWebhook(request);
  if (!outcome.ok)
    return outcome.code === 'invalid_secret'
      ? new Response('Unauthorized', { status: 401 })
      : new Response('Not available', { status: 404 });
  return Response.json({ received: true });
}
