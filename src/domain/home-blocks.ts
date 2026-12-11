/** Homepage blocks (SPEC 4.2): order and visibility come from data, so the admin can rearrange them. */

export const HOME_BLOCK_TYPES = [
  'hero',
  'category_tiles',
  'new_products',
  'promotions',
  'travel_guide',
  'usp',
  'newsletter',
] as const;
export type HomeBlockType = (typeof HOME_BLOCK_TYPES)[number];

export type BlockLike = {
  type: string;
  position: number;
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
};

const isKnown = (t: string): t is HomeBlockType =>
  (HOME_BLOCK_TYPES as readonly string[]).includes(t);

/** Enabled, in-schedule blocks of a known type, ordered by position (stable for equal positions). */
export function activeBlocks<T extends BlockLike>(
  blocks: readonly T[],
  now: Date,
): (T & { type: HomeBlockType })[] {
  return blocks
    .filter(
      (b): b is T & { type: HomeBlockType } =>
        b.enabled &&
        isKnown(b.type) &&
        (!b.startsAt || b.startsAt.getTime() <= now.getTime()) &&
        (!b.endsAt || b.endsAt.getTime() > now.getTime()),
    )
    .map((b, i) => ({ b, i }))
    .sort((x, y) => x.b.position - y.b.position || x.i - y.i)
    .map((x) => x.b);
}

export type LinkTarget =
  | { kind: 'category'; key: string; query?: string }
  | { kind: 'route'; path: '/promotions' | '/search' | '/cart' };

/** Parses a link spec stored in data: "category:suitcases?stoc=1" or "route:/promotions". */
export function parseLinkSpec(spec: string | null | undefined): LinkTarget | null {
  if (!spec) return null;
  const [head, query] = spec.split('?', 2) as [string, string | undefined];
  if (head.startsWith('category:')) {
    const key = head.slice('category:'.length);
    return /^[a-z0-9-]+$/.test(key) ? { kind: 'category', key, query } : null;
  }
  if (head === 'route:/promotions' || head === 'route:/search' || head === 'route:/cart')
    return {
      kind: 'route',
      path: head.slice('route:'.length) as '/promotions' | '/search' | '/cart',
    };
  return null;
}
