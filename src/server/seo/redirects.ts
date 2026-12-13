import { normalizePath, resolveRedirect } from '@/domain/seo';
import { prisma } from '@/server/db';

type Target = { toPath: string; statusCode: number };

/** The proxy bundle has its own copy of this cache, so an admin change reaches it within this time. */
const TTL_MS = 5_000;
let cache: { at: number; map: Map<string, Target> } | null = null;

/** The whole redirect table is small; it is cached for a few seconds so the proxy does not hit the database per request. */
async function loadMap(): Promise<Map<string, Target>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.map;
  const rows = await prisma.redirect.findMany({
    select: { fromPath: true, toPath: true, statusCode: true },
  });
  const map = new Map(
    rows.map((r) => [normalizePath(r.fromPath), { toPath: r.toPath, statusCode: r.statusCode }]),
  );
  cache = { at: Date.now(), map };
  return map;
}

export function clearRedirectCache() {
  cache = null;
}

/** The final target for a request path, counting the hit; null when there is none (or the database is down). */
export async function findRedirect(pathname: string): Promise<Target | null> {
  try {
    const map = await loadMap();
    if (map.size === 0) return null;
    const hit = resolveRedirect(map, pathname);
    if (hit) {
      void prisma.redirect
        .updateMany({
          where: { fromPath: normalizePath(pathname) },
          data: { hits: { increment: 1 } },
        })
        .catch(() => undefined);
    }
    return hit;
  } catch {
    return null;
  }
}
