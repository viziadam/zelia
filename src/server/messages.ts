import { applyOverrides, type MessageApp } from '@/domain/content';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';

/** Admin overrides of the catalogue texts (SPEC 5.10): `key → value` for one app and language. */
export async function loadOverrides(
  app: MessageApp,
  locale: AppLocale,
): Promise<Record<string, string>> {
  const rows = await prisma.messageOverride.findMany({
    where: { app, locale },
    select: { key: true, value: true },
  });
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

type Cached = { at: number; messages: Record<string, unknown> };
const TTL_MS = 30_000;
const shopCache = new Map<AppLocale, Cached>();

/** Forget the cached storefront catalogues (after an admin saves texts). */
export function clearMessageCache(): void {
  shopCache.clear();
}

/**
 * The storefront catalogue of a language with the admin overrides applied. Cached for a short time so
 * a page view does not query the database for the texts; saving texts in the admin clears the cache.
 * A database problem must not take the shop down: the plain catalogue is used then.
 */
export async function getShopMessages(locale: AppLocale): Promise<Record<string, unknown>> {
  const hit = shopCache.get(locale);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.messages;
  const base = (await import(`../../messages/shop/${locale}.json`)).default as Record<
    string,
    unknown
  >;
  let messages = base;
  try {
    messages = applyOverrides(base, await loadOverrides('shop', locale));
  } catch {
    return base;
  }
  shopCache.set(locale, { at: Date.now(), messages });
  return messages;
}
