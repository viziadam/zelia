import { isSitemapFile, sitemapXml } from '@/server/seo/sitemap';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, ctx: { params: Promise<{ file: string }> }) {
  const locale = isSitemapFile((await ctx.params).file);
  if (!locale) return new Response('Not found', { status: 404 });
  return new Response(await sitemapXml(locale), {
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': 'public, max-age=0, s-maxage=3600',
    },
  });
}
