/**
 * Search input rules (SPEC 4.8): queries are matched accent-insensitively, so "geanta" finds "geantă".
 * The database applies the same folding (`unaccent(lower(...))`) to the product text.
 */

export const MAX_TOKENS = 6;
export const MAX_TOKEN_LENGTH = 30;

/** Lowercase, accents stripped (ă→a, ș/ş→s, ț/ţ→t, ő→o …), everything else becomes single spaces. */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export type SearchInput = { text: string; tokens: string[] };

export function parseSearchInput(raw: string): SearchInput {
  const words = normalizeSearchText(raw.slice(0, 200))
    .split(' ')
    .filter(Boolean)
    .map((w) => w.slice(0, MAX_TOKEN_LENGTH));
  // One-letter words ("a", "s") only add noise unless nothing else was typed.
  const meaningful = words.filter((w) => w.length > 1);
  const tokens = (meaningful.length ? meaningful : words).slice(0, MAX_TOKENS);
  return { text: tokens.join(' '), tokens };
}

export type ScoredCandidate = {
  id: string;
  groupId: string | null;
  score: number;
  name: string;
  available: number;
  publishedAt: number;
};

/** Best score first; variants of one group collapse into their best-scoring member. */
export function rankByRelevance<T extends ScoredCandidate>(candidates: T[]): T[] {
  const better = (a: T, b: T) =>
    b.score - a.score ||
    Number(b.available > 0) - Number(a.available > 0) ||
    b.publishedAt - a.publishedAt ||
    a.name.localeCompare(b.name, 'ro') ||
    a.id.localeCompare(b.id);
  const bestByGroup = new Map<string, T>();
  const singles: T[] = [];
  for (const c of candidates) {
    if (!c.groupId) {
      singles.push(c);
      continue;
    }
    const cur = bestByGroup.get(c.groupId);
    if (!cur || better(c, cur) < 0) bestByGroup.set(c.groupId, c);
  }
  return [...singles, ...bestByGroup.values()].sort(better);
}
