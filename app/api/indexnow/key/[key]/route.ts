import { getIndexNowKey } from '@/server/seo/indexnow';

export const dynamic = 'force-dynamic';

/** `/{key}.txt` (rewritten here by next.config) must contain exactly the key: that is how IndexNow checks ownership. */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string }> }) {
  const { key: asked } = await params;
  const key = await getIndexNowKey();
  if (!key || asked !== key) return new Response('Not found', { status: 404 });
  return new Response(key, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
