import { describe, expect, it } from 'vitest';
import { defaultVoice } from './brand-voice';
import { protectFields, restoreFields, toFieldSet } from './translation-draft';

const SRC = toFieldSet({
  name: ' Rucsac de oraș ',
  descriptionShort: null,
  descriptionLong: '<p>Rucsac <strong>impermeabil</strong>, {{brand}}.</p>',
});
const hu = (voice = defaultVoice('hu')) => ({ locale: 'hu' as const, voice });

describe('protectFields', () => {
  it('keeps only the filled fields, trimmed, with their tags tokenised', () => {
    const p = protectFields(SRC)!;
    expect(p.keys).toEqual(['name', 'descriptionLong']);
    expect(p.texts).toEqual(['Rucsac de oraș', '⟦0⟧Rucsac ⟦1⟧impermeabil⟦2⟧, ⟦3⟧.⟦4⟧']);
    expect(p.tokens[1]).toHaveLength(5);
  });
  it('refuses a field that already contains the token brackets', () => {
    expect(protectFields(toFieldSet({ name: 'x ⟦1⟧' }))).toBeNull();
  });
});

describe('restoreFields', () => {
  const prepared = protectFields(SRC)!;
  it('restores tags and variables into the translated texts', () => {
    const r = restoreFields(
      prepared,
      ['Városi hátizsák', '⟦0⟧Vízálló ⟦1⟧hátizsák⟦2⟧, ⟦3⟧.⟦4⟧'],
      hu(),
    );
    expect(r).toEqual({
      ok: true,
      fields: {
        name: 'Városi hátizsák',
        descriptionShort: null,
        descriptionLong: '<p>Vízálló <strong>hátizsák</strong>, {{brand}}.</p>',
      },
      issues: [],
    });
  });
  it('refuses a translation that lost a tag or a variable', () => {
    expect(restoreFields(prepared, ['Városi hátizsák', '⟦0⟧Vízálló⟦4⟧'], hu())).toEqual({
      ok: false,
      error: 'token_mismatch',
    });
  });
  it('refuses a wrong number of texts or an empty name', () => {
    expect(restoreFields(prepared, ['x'], hu())).toEqual({ ok: false, error: 'count_mismatch' });
    expect(restoreFields(prepared, ['  ', '⟦0⟧a⟦1⟧⟦2⟧⟦3⟧⟦4⟧'], hu())).toEqual({
      ok: false,
      error: 'name_missing',
    });
  });
  it('flags cedilla diacritics in Romanian, banned phrases and personal data without refusing', () => {
    const p = protectFields(toFieldSet({ name: 'City backpack', descriptionShort: 'Light bag' }))!;
    const voice = { bannedPhrases: ['cel mai bun'], aiCliches: [] };
    const r = restoreFields(p, ['Rucsac de oraş', 'Cel mai bun, scrie la a@b.ro'], {
      locale: 'ro',
      voice,
    });
    expect(r.ok && r.issues.map((i) => i.code).sort()).toEqual([
      'banned_phrase',
      'cedilla_diacritics',
      'personal_data',
    ]);
  });
  it('does not repeat the same finding for several fields', () => {
    const p = protectFields(toFieldSet({ name: 'a', descriptionShort: 'b' }))!;
    const r = restoreFields(p, ['oraş', 'oraş'], { locale: 'ro', voice: defaultVoice('ro') });
    expect(r.ok && r.issues).toHaveLength(1);
  });
});
