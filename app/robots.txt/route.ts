import { robotsTxt } from '@/domain/seo';
import { getStoreInfo } from '@/server/store-settings';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { siteUrl } = await getStoreInfo();
  return new Response(robotsTxt(siteUrl), {
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=3600',
    },
  });
}
