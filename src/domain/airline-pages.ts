import { cabinFit, type CabinLimit } from './cabin';
import { slugify } from '@/lib/slug';
import type { AppLocale } from '@/i18n/routing';

/** Cabin-baggage pages per airline (SPEC-GROWTH S5.5), built from the admin-maintained `AirlineCabinSize` rows. */

/** Setting key of the switch for the airline pages (off by default until the owner checked the sizes). */
export const AIRLINE_PAGES_KEY = 'guides.airlinePages';

export type AirlineRow = {
  airline: string;
  bagType: string;
  maxHeightCm: number;
  maxWidthCm: number;
  maxDepthCm: number;
  maxWeightKg: number | null;
  enabled: boolean;
  position: number;
  updatedAt: Date;
};

export type AirlineSize = CabinLimit & { bagType: string };
export type AirlinePage = {
  /** Stable airline key, the same value the cabin filter uses (`slugify(name)`). */
  slug: string;
  name: string;
  sizes: AirlineSize[];
  updatedAt: Date;
};

const positive = (n: number) => Number.isFinite(n) && n > 0;

/** One page per airline with at least one enabled row whose three dimensions are filled in. */
export function buildAirlinePages(rows: readonly AirlineRow[]): AirlinePage[] {
  const pages = new Map<string, AirlinePage>();
  for (const r of [...rows].sort((a, b) => a.position - b.position)) {
    const name = r.airline.trim();
    const slug = slugify(name);
    if (!r.enabled || !slug) continue;
    if (![r.maxHeightCm, r.maxWidthCm, r.maxDepthCm].every(positive)) continue;
    const page = pages.get(slug) ?? { slug, name, sizes: [], updatedAt: r.updatedAt };
    page.sizes.push({
      bagType: r.bagType,
      heightCm: r.maxHeightCm,
      widthCm: r.maxWidthCm,
      depthCm: r.maxDepthCm,
      maxWeightKg: r.maxWeightKg,
    });
    if (r.updatedAt > page.updatedAt) page.updatedAt = r.updatedAt;
    pages.set(slug, page);
  }
  return [...pages.values()];
}

/** The most generous allowance (largest volume): the one a cabin suitcase has to fit. */
export function largestLimit(sizes: readonly AirlineSize[]): AirlineSize | null {
  let best: AirlineSize | null = null;
  const volume = (s: AirlineSize) => s.heightCm * s.widthCm * s.depthCm;
  for (const s of sizes) if (!best || volume(s) > volume(best)) best = s;
  return best;
}

type Measured = {
  heightCm?: number | null;
  widthCm?: number | null;
  depthCm?: number | null;
  weightKg?: number | null;
};

/** Products that surely fit the allowance; unknown dimensions never count as fitting. */
export function fittingProducts<T extends Measured>(
  products: readonly T[],
  limit: CabinLimit | null,
): T[] {
  if (!limit) return [];
  return products.filter((p) => cabinFit(p, limit).fits);
}

const PREFIX: Record<AppLocale, string> = {
  ro: 'bagaj-de-mana-',
  hu: 'kezipoggyasz-',
  en: 'cabin-baggage-',
};

export const airlinePageSlug = (locale: AppLocale, airlineSlug: string) =>
  `${PREFIX[locale]}${airlineSlug}`;

/** The airline key inside a page slug of this language, or null when the slug is not an airline page. */
export function parseAirlinePageSlug(locale: AppLocale, slug: string): string | null {
  const prefix = PREFIX[locale];
  if (!slug.startsWith(prefix)) return null;
  const rest = slug.slice(prefix.length);
  return rest ? rest : null;
}
