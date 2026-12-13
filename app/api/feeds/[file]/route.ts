import { feedKindForFile, FEED_FILES } from '@/domain/feeds';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { isValidFeedToken, loadFeedSwitches, renderFeedFor } from '@/server/feeds';

export const dynamic = 'force-dynamic';

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
  });

/**
 * Product feeds for ad and comparison channels. The address carries a secret token; a wrong token
 * and a switched-off feed look the same (a plain 404), so nothing is revealed to a guesser.
 */
export async function GET(request: Request, ctx: { params: Promise<{ file: string }> }) {
  const kind = feedKindForFile((await ctx.params).file);
  const url = new URL(request.url);
  if (!kind || !(await isValidFeedToken(url.searchParams.get('token')))) return notFound();
  if (!(await loadFeedSwitches())[kind]) return notFound();
  const lang = url.searchParams.get('lang') ?? 'ro';
  const locale = LOCALES.find((l) => l === lang) as AppLocale | undefined;
  if (!locale) return notFound();
  const body = await renderFeedFor(kind, locale);
  return new Response(body, {
    headers: {
      'Content-Type': FEED_FILES[kind].contentType,
      'X-Robots-Tag': 'noindex, nofollow',
      'Cache-Control': 'private, max-age=0, s-maxage=300',
    },
  });
}
