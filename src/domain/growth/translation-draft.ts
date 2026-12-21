/**
 * The fields of a product translation as they travel through the machine translator (S7.5): tags and variables
 * are protected, the answer is checked and restored, and the deterministic quality checks run on the result.
 * Pure.
 */
import type { BrandVoice, VoiceLocale } from './brand-voice';
import { checkDiacritics, checkPersonalData, checkPhrases, type Issue } from './quality-checks';
import { protect, restore } from './translate-protect';

export const FIELD_KEYS = ['name', 'descriptionShort', 'descriptionLong'] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];
export type FieldSet = Record<FieldKey, string | null>;

const clean = (v: string | null | undefined): string | null => {
  const t = (v ?? '').trim();
  return t === '' ? null : t;
};

export const toFieldSet = (v: Partial<Record<FieldKey, string | null>>): FieldSet => ({
  name: clean(v.name),
  descriptionShort: clean(v.descriptionShort),
  descriptionLong: clean(v.descriptionLong),
});

export type ProtectedFields = {
  /** The non-empty fields in a fixed order, tags and variables replaced by tokens. */
  keys: FieldKey[];
  texts: string[];
  tokens: string[][];
};

/** Null when a field already contains the token brackets (it cannot be protected safely). */
export function protectFields(source: FieldSet): ProtectedFields | null {
  const keys = FIELD_KEYS.filter((k) => source[k] !== null);
  const texts: string[] = [];
  const tokens: string[][] = [];
  for (const k of keys) {
    const p = protect(source[k]!);
    if (!p) return null;
    texts.push(p.text);
    tokens.push(p.tokens);
  }
  return { keys, texts, tokens };
}

export type RestoredFields =
  | { ok: true; fields: FieldSet; issues: Issue[] }
  | { ok: false; error: 'name_missing' | 'count_mismatch' | 'token_mismatch' };

/**
 * Puts the tags and variables back into the translated texts and runs the deterministic checks that make sense
 * for a translation: Romanian diacritics, the owner's banned phrases and clichés, personal data. Price and
 * attribute facts are not re-checked: a translation may not add facts, and the model is told so.
 */
export function restoreFields(
  prepared: ProtectedFields,
  translated: readonly string[],
  target: { locale: VoiceLocale; voice: Pick<BrandVoice, 'bannedPhrases' | 'aiCliches'> },
): RestoredFields {
  if (translated.length !== prepared.keys.length) return { ok: false, error: 'count_mismatch' };
  const fields: FieldSet = { name: null, descriptionShort: null, descriptionLong: null };
  for (const [i, k] of prepared.keys.entries()) {
    const r = restore(translated[i]!, prepared.tokens[i]!);
    if (!r.ok) return { ok: false, error: 'token_mismatch' };
    fields[k] = clean(r.text);
  }
  if (!fields.name) return { ok: false, error: 'name_missing' };
  const all = FIELD_KEYS.map((k) => fields[k]).filter((v): v is string => v !== null);
  const issues: Issue[] = [];
  for (const t of all) {
    issues.push(
      ...checkDiacritics(target.locale, t),
      ...checkPhrases(t, target.voice),
      ...checkPersonalData(t),
    );
  }
  const seen = new Set<string>();
  return {
    ok: true,
    fields,
    issues: issues.filter((i) => {
      const key = `${i.code}:${i.detail ?? ''}`;
      return seen.has(key) ? false : (seen.add(key), true);
    }),
  };
}
