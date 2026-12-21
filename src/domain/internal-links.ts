/** Internal links around categories (SPEC-GROWTH S5.4): related categories, popular searches, "more in this category". */

export const MAX_POPULAR_SEARCHES = 8;
export const MAX_SEARCH_TERM_LENGTH = 60;
export const MORE_IN_CATEGORY_LIMIT = 6;

/** One search term per line (or an array); trimmed, single-spaced, unique ignoring case, capped. */
export function cleanPopularSearches(raw: unknown): string[] {
  const lines = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/\r?\n/) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of lines) {
    if (typeof line !== 'string') continue;
    const term = line.trim().replace(/\s+/g, ' ');
    if (!term || term.length > MAX_SEARCH_TERM_LENGTH) continue;
    const key = term.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(term);
    if (out.length === MAX_POPULAR_SEARCHES) break;
  }
  return out;
}

/** The chosen related categories in the chosen order; missing (deleted/disabled), repeated and the category itself are skipped. */
export function resolveRelated<T extends { id: string }>(
  ids: readonly string[],
  byId: ReadonlyMap<string, T>,
  selfId: string,
): T[] {
  const out: T[] = [];
  const seen = new Set<string>([selfId]);
  for (const id of ids) {
    const found = byId.get(id);
    if (!found || seen.has(id)) continue;
    seen.add(id);
    out.push(found);
  }
  return out;
}

/** Links for the product page block "More in this category": related first, then subcategories, then siblings. */
export function moreInCategory<T extends { id: string }>(input: {
  selfId: string;
  related: readonly T[];
  children: readonly T[];
  siblings: readonly T[];
  limit?: number;
}): T[] {
  const seen = new Set<string>([input.selfId]);
  const out: T[] = [];
  for (const c of [...input.related, ...input.children, ...input.siblings]) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out.slice(0, input.limit ?? MORE_IN_CATEGORY_LIMIT);
}

/** Text split into paragraphs on blank lines; empty input gives no paragraphs (so no empty block is rendered). */
export function paragraphs(text: string | null | undefined): string[] {
  return (text ?? '')
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
