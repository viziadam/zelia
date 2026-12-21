import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { localizedPath } from '@/i18n/paths';
import { prisma } from '@/server/db';
import { pingCategory, pingProduct } from '@/server/seo/indexnow';
import { loadCategoryPaths } from '@/server/seo/paths';

/** What an applied change belongs to: a product or a category (the pages the measurement looks at). */
export type ChangeTarget = {
  kind: 'product' | 'category';
  id: string;
  locale: 'ro' | 'hu' | 'en';
};

const locale = z.enum(['ro', 'hu', 'en']);
const targetSchema = z.union([
  z.object({ kind: z.enum(['product', 'category']), id: z.string().min(1), locale }),
  z.object({ imageId: z.string().min(1), locale }),
]);

/** Resolves the page a recommendation changed from its stored target (or `proposed`); null when it has none. */
export async function targetOfChange(
  type: string,
  applied: unknown,
  proposed: unknown,
): Promise<ChangeTarget | null> {
  if (
    type !== 'meta_rewrite' &&
    type !== 'missing_meta_description' &&
    type !== 'category_text' &&
    type !== 'missing_alt_text'
  )
    return null;
  const fromApplied = (applied as { target?: unknown } | null)?.target;
  const parsed = targetSchema.safeParse(fromApplied ?? proposed);
  if (!parsed.success) return null;
  const t = parsed.data;
  if ('imageId' in t) {
    const image = await prisma.productImage.findUnique({
      where: { id: t.imageId },
      select: { productId: true },
    });
    return image ? { kind: 'product', id: image.productId, locale: t.locale } : null;
  }
  return t;
}

/** The public address of the changed page, or null when it is not published in that language. */
export async function pathOfTarget(t: ChangeTarget): Promise<string | null> {
  if (t.kind === 'product') {
    const row = await prisma.productTranslation.findUnique({
      where: { productId_locale: { productId: t.id, locale: t.locale } },
      select: { slug: true },
    });
    return row ? localizedPath(t.locale, '/p/[slug]', { slug: row.slug }) : null;
  }
  return (await loadCategoryPaths()).get(t.id)?.[t.locale] ?? null;
}

/**
 * Makes an applied change visible to the world: the product's `updatedAt` moves (the sitemap's `lastmod`), the
 * cached page is refreshed and the search engines are told (IndexNow; without a key that is a no-op). Best
 * effort: the change itself is already saved, so nothing here may fail it. Outside a Next.js request (the
 * worker, tests) the cache refresh has nothing to refresh and is skipped.
 */
export async function publishChange(rec: {
  type: string;
  applied: unknown;
  proposed: unknown;
}): Promise<void> {
  try {
    const target = await targetOfChange(rec.type, rec.applied, rec.proposed);
    if (!target) return;
    if (target.kind === 'product')
      await prisma.product.update({ where: { id: target.id }, data: { updatedAt: new Date() } });
    const path = await pathOfTarget(target);
    if (path) {
      try {
        revalidatePath(path);
      } catch {
        // not in a request context
      }
    }
    if (target.kind === 'product') await pingProduct(target.id);
    else await pingCategory(target.id);
  } catch {
    // best effort
  }
}
