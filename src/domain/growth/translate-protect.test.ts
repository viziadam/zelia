import { describe, expect, it } from 'vitest';
import {
  canMoveDraft,
  isOpenDraft,
  protect,
  restore,
  sameMarkup,
  uniqueSlug,
} from './translate-protect';

const HTML =
  '<p>Rucsac <strong>impermeabil</strong> pentru <a href="/ro/c/rucsaci" class="x">oraș</a>.<br/></p>';

describe('protect and restore', () => {
  it('swaps tags and variables for numbered tokens and gives the original back', () => {
    const src = `${HTML} Salut {{firstName}}, ai {{count}} produse.`;
    const p = protect(src)!;
    expect(p.text).toBe(
      '⟦0⟧Rucsac ⟦1⟧impermeabil⟦2⟧ pentru ⟦3⟧oraș⟦4⟧.⟦5⟧⟦6⟧ Salut ⟦7⟧, ai ⟦8⟧ produse.',
    );
    expect(p.tokens).toHaveLength(9);
    expect(p.tokens[3]).toBe('<a href="/ro/c/rucsaci" class="x">');
    const r = restore(p.text, p.tokens);
    expect(r).toEqual({ ok: true, text: src });
  });

  it('plain text has no tokens and restores to itself', () => {
    const p = protect('Valiză de cabină, 38 L')!;
    expect(p.tokens).toEqual([]);
    expect(restore('Kabin bőrönd, 38 L', p.tokens)).toEqual({
      ok: true,
      text: 'Kabin bőrönd, 38 L',
    });
  });

  it('the translation may reorder the tokens with the words', () => {
    const p = protect('<b>Nou</b> rucsac')!;
    const r = restore('Új hátizsák ⟦0⟧új⟦1⟧', p.tokens);
    expect(r).toEqual({ ok: true, text: 'Új hátizsák <b>új</b>' });
  });

  it('refuses a translation that loses a token', () => {
    const p = protect('<b>Nou</b> {{name}}')!;
    expect(restore('⟦0⟧Új⟦1⟧', p.tokens)).toEqual({ ok: false, reason: 'token_mismatch' });
  });

  it('refuses a duplicated token', () => {
    const p = protect('<b>Nou</b>')!;
    expect(restore('⟦0⟧Új⟦0⟧⟦1⟧', p.tokens)).toEqual({ ok: false, reason: 'token_mismatch' });
  });

  it('refuses an invented token or a stray bracket', () => {
    const p = protect('<b>Nou</b>')!;
    expect(restore('⟦0⟧Új⟦1⟧⟦2⟧', p.tokens)).toEqual({ ok: false, reason: 'token_mismatch' });
    expect(restore('⟦0⟧Új⟦1⟧ ⟦', p.tokens)).toEqual({ ok: false, reason: 'token_mismatch' });
    expect(restore('Új ⟦3⟧', [])).toEqual({ ok: false, reason: 'token_mismatch' });
  });

  it('a model that rewrote a tag attribute cannot slip it through: tags only come from the source', () => {
    const p = protect('<a href="/ro/x">link</a>')!;
    const r = restore('⟦0⟧hivatkozás⟦1⟧', p.tokens);
    expect(r).toEqual({ ok: true, text: '<a href="/ro/x">hivatkozás</a>' });
  });

  it('protects comments and keeps text that merely contains angle brackets in prose', () => {
    const p = protect('a < b and c > d <!-- note -->')!;
    expect(p.tokens).toEqual(['<!-- note -->']);
  });

  it('refuses source text that already contains the token brackets', () => {
    expect(protect('x ⟦0⟧ y')).toBeNull();
  });
});

describe('sameMarkup', () => {
  it('compares tags and variables regardless of the words', () => {
    expect(sameMarkup('<b>Nou</b> {{a}}', '{{a}} <b>Új</b>')).toBe(true);
    expect(sameMarkup('<b>Nou</b> {{a}}', '<i>Új</i> {{a}}')).toBe(false);
    expect(sameMarkup('<b>Nou</b>', '<b>Új</b> {{a}}')).toBe(false);
  });
});

describe('drafts', () => {
  it('walks pending -> ready -> approved or rejected; failed can only be rejected', () => {
    expect(canMoveDraft('pending', 'ready')).toBe(true);
    expect(canMoveDraft('pending', 'approved')).toBe(false);
    expect(canMoveDraft('ready', 'approved')).toBe(true);
    expect(canMoveDraft('ready', 'rejected')).toBe(true);
    expect(canMoveDraft('failed', 'approved')).toBe(false);
    expect(canMoveDraft('failed', 'rejected')).toBe(true);
    expect(canMoveDraft('approved', 'rejected')).toBe(false);
    expect(canMoveDraft('rejected', 'ready')).toBe(false);
  });
  it('only pending and ready drafts are open', () => {
    expect(isOpenDraft('pending')).toBe(true);
    expect(isOpenDraft('ready')).toBe(true);
    expect(isOpenDraft('failed')).toBe(false);
    expect(isOpenDraft('approved')).toBe(false);
  });
  it('finds the first free slug', () => {
    expect(uniqueSlug('rucsac', new Set())).toBe('rucsac');
    expect(uniqueSlug('rucsac', new Set(['rucsac']))).toBe('rucsac-2');
    expect(uniqueSlug('rucsac', new Set(['rucsac', 'rucsac-2']))).toBe('rucsac-3');
    expect(uniqueSlug('', new Set())).toBe('product');
  });
});
