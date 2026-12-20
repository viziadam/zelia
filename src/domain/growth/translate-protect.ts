/**
 * Safe machine translation of markup (SPEC-GROWTH S7.5): HTML tags and `{{variables}}` must come out of the model
 * exactly as they went in. They are swapped for numbered tokens before the text is sent and put back afterwards;
 * a translation that loses, duplicates or invents a token is refused. Pure.
 */

const OPEN = '⟦';
const CLOSE = '⟧';
// A tag (`<b>`, `</p>`, `<a href="…">`, `<br/>`, comments) or a `{{variable}}`.
const PROTECTED_RE = /<!--[\s\S]*?-->|<\/?[a-zA-Z][^<>]*>|\{\{[^{}]*\}\}/g;
const TOKEN_RE = new RegExp(`${OPEN}(\\d+)${CLOSE}`, 'g');

export type Protected = { text: string; tokens: string[] };

/** Replaces every tag and variable by `⟦n⟧`. Text that already contains the token brackets is refused. */
export function protect(source: string): Protected | null {
  if (source.includes(OPEN) || source.includes(CLOSE)) return null;
  const tokens: string[] = [];
  const text = source.replace(PROTECTED_RE, (m) => {
    tokens.push(m);
    return `${OPEN}${tokens.length - 1}${CLOSE}`;
  });
  return { text, tokens };
}

export type RestoreResult = { ok: true; text: string } | { ok: false; reason: 'token_mismatch' };

/**
 * Puts the originals back. Every token of the source must appear exactly once in the translation and no other
 * token may appear (word order may change: tokens may move). Anything else is `token_mismatch`.
 */
export function restore(translated: string, tokens: readonly string[]): RestoreResult {
  const seen = new Map<number, number>();
  for (const m of translated.matchAll(TOKEN_RE)) {
    const i = Number(m[1]);
    seen.set(i, (seen.get(i) ?? 0) + 1);
  }
  for (let i = 0; i < tokens.length; i++)
    if (seen.get(i) !== 1) return { ok: false, reason: 'token_mismatch' };
  for (const i of seen.keys())
    if (i >= tokens.length) return { ok: false, reason: 'token_mismatch' };
  const text = translated.replace(TOKEN_RE, (_m, n: string) => tokens[Number(n)]!);
  return /[⟦⟧]/.test(text) ? { ok: false, reason: 'token_mismatch' } : { ok: true, text };
}

/** True when the translated text has the same tags and variables as the source (same multiset, any order of text). */
export function sameMarkup(source: string, translated: string): boolean {
  const a = (source.match(PROTECTED_RE) ?? []).slice().sort();
  const b = (translated.match(PROTECTED_RE) ?? []).slice().sort();
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

// ---- drafts ---------------------------------------------------------------------------------------------------

export const DRAFT_STATUSES = ['pending', 'ready', 'failed', 'approved', 'rejected'] as const;
export type DraftStatus = (typeof DRAFT_STATUSES)[number];

const DRAFT_TRANSITIONS: Record<DraftStatus, readonly DraftStatus[]> = {
  pending: ['ready', 'failed'],
  ready: ['approved', 'rejected'],
  failed: ['rejected'],
  approved: [],
  rejected: [],
};
export const canMoveDraft = (from: DraftStatus, to: DraftStatus): boolean =>
  DRAFT_TRANSITIONS[from].includes(to);

/** A draft that is still open blocks a second request for the same product and language. */
export const isOpenDraft = (s: DraftStatus): boolean => s === 'pending' || s === 'ready';

/** `name`, `name-2`, `name-3` … the first slug that is not taken. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  const root = base || 'product';
  if (!taken.has(root)) return root;
  for (let i = 2; ; i++) {
    const s = `${root}-${i}`;
    if (!taken.has(s)) return s;
  }
}
