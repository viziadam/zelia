import { buildIndexNowBodies, isValidIndexNowKey } from '@/domain/indexing';
import { localizedPath } from '@/i18n/paths';
import { LOCALES } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { loadCategoryPaths } from '@/server/seo/paths';
import { getSettings } from '@/server/settings';
import { getStoreInfo } from '@/server/store-settings';

export const INDEXNOW_KEY_SETTING = 'seo.indexNowKey';
const ENDPOINT = 'https://api.indexnow.org/indexnow';

export type IndexNowBody = ReturnType<typeof buildIndexNowBodies>[number];
export type IndexNowAdapter = {
  submit(body: IndexNowBody): Promise<{ ok: boolean; status: number }>;
};

/** The real IndexNow endpoint (Bing, Yandex and others share submissions). `fetch` is injectable for tests. */
export class HttpIndexNowAdapter implements IndexNowAdapter {
  constructor(private readonly doFetch: typeof fetch = fetch) {}
  async submit(body: IndexNowBody) {
    const res = await this.doFetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
    // 200 and 202 both mean accepted.
    return { ok: res.status === 200 || res.status === 202, status: res.status };
  }
}

/** Test and development adapter: records what would have been sent, sends nothing. */
export class MockIndexNowAdapter implements IndexNowAdapter {
  readonly submissions: IndexNowBody[] = [];
  async submit(body: IndexNowBody) {
    this.submissions.push(body);
    return { ok: true, status: 200 };
  }
}

export const mockIndexNow = new MockIndexNowAdapter();

/** Outside production nothing leaves the machine (like the card and e-mail mocks). */
export const getIndexNowAdapter = (): IndexNowAdapter =>
  process.env.NODE_ENV === 'production' ? new HttpIndexNowAdapter() : mockIndexNow;

/** The IndexNow key: the admin value first, then the `INDEXNOW_KEY` environment variable. */
export async function getIndexNowKey(): Promise<string | null> {
  const s = (await getSettings([INDEXNOW_KEY_SETTING]))[INDEXNOW_KEY_SETTING];
  const key = (typeof s === 'string' && s.trim() ? s : (process.env.INDEXNOW_KEY ?? '')).trim();
  return isValidIndexNowKey(key) ? key : null;
}

/** Tells search engines about changed addresses; without a key this does nothing ("not connected"). */
export async function notifyIndexNow(
  paths: string[],
  adapter: IndexNowAdapter = getIndexNowAdapter(),
): Promise<{ status: 'not_configured' | 'sent' | 'nothing'; sent: number }> {
  const key = await getIndexNowKey();
  if (!key) return { status: 'not_configured', sent: 0 };
  const { siteUrl } = await getStoreInfo();
  const host = new URL(siteUrl).host;
  const bodies = buildIndexNowBodies({
    host,
    key,
    keyLocation: `${siteUrl}/${key}.txt`,
    urls: paths.map((p) => `${siteUrl}${p}`),
  });
  let sent = 0;
  for (const b of bodies) {
    await adapter.submit(b);
    sent += b.urlList.length;
  }
  return { status: sent ? 'sent' : 'nothing', sent };
}

/** Best effort after an admin save: a failing ping must never fail the save. */
async function safely(task: () => Promise<unknown>): Promise<void> {
  try {
    await task();
  } catch {
    // ignore
  }
}

export const pingProduct = (productId: string) =>
  safely(async () => {
    const rows = await prisma.productTranslation.findMany({
      where: { productId, product: { status: 'ACTIVE' } },
      select: { locale: true, slug: true },
    });
    await notifyIndexNow(rows.map((r) => localizedPath(r.locale, '/p/[slug]', { slug: r.slug })));
  });

export const pingCategory = (categoryId: string) =>
  safely(async () => {
    const paths = (await loadCategoryPaths()).get(categoryId);
    if (paths) await notifyIndexNow(Object.values(paths).filter((p): p is string => !!p));
  });

export const pingPage = (pageId: string) =>
  safely(async () => {
    const rows = await prisma.pageTranslation.findMany({
      where: { pageId, page: { published: true } },
      select: { locale: true, slug: true },
    });
    await notifyIndexNow(
      rows
        .filter((r) => LOCALES.includes(r.locale))
        .map((r) => localizedPath(r.locale, '/pages/[slug]', { slug: r.slug })),
    );
  });

export const pingGuide = (guideId: string) =>
  safely(async () => {
    const rows = await prisma.guideTranslation.findMany({
      where: { guideId, guide: { published: true } },
      select: { locale: true, slug: true },
    });
    await notifyIndexNow(
      rows
        .filter((r) => LOCALES.includes(r.locale))
        .map((r) => localizedPath(r.locale, '/guides/[slug]', { slug: r.slug })),
    );
  });
