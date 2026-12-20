import { describe, expect, it } from 'vitest';
import { defaultVoice, type VoiceLocale } from '@/domain/growth/brand-voice';
import { toFieldSet } from '@/domain/growth/translation-draft';
import { collectBatches } from './runner';
import { testDeps } from './test-support';
import {
  approveDraft,
  fillTranslationDrafts,
  rejectDraft,
  requestProductTranslations,
  type DraftRow,
  type DraftStore,
  type TranslatorDeps,
} from './translation-drafts';

function memoryDraftStore(): DraftStore & {
  rows: DraftRow[];
  translations: Map<string, { slug: string; name: string; descriptionLong: string | null }>;
} {
  const rows: DraftRow[] = [];
  const translations = new Map<
    string,
    { slug: string; name: string; descriptionLong: string | null }
  >();
  let n = 0;
  return {
    rows,
    translations,
    async hasOpen(entity, entityId, locale) {
      return rows.some(
        (r) =>
          r.entity === entity &&
          r.entityId === entityId &&
          r.locale === locale &&
          (r.status === 'pending' || r.status === 'ready'),
      );
    },
    async create(d) {
      const row: DraftRow = {
        id: `d${++n}`,
        name: null,
        descriptionShort: null,
        descriptionLong: null,
        status: 'pending',
        error: null,
        issues: [],
        createdAt: new Date('2026-12-10T10:00:00Z'),
        ...d,
      };
      rows.push(row);
      return row;
    },
    async get(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async list(statuses) {
      return rows.filter((r) => statuses.includes(r.status));
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
    async takenSlugs(locale) {
      return new Set(
        [...translations].filter(([k]) => k.endsWith(`:${locale}`)).map(([, v]) => v.slug),
      );
    },
    async currentSlug(productId, locale) {
      return translations.get(`${productId}:${locale}`)?.slug ?? null;
    },
    async writeProductTranslation(w) {
      translations.set(`${w.productId}:${w.locale}`, {
        slug: w.slug,
        name: w.name,
        descriptionLong: w.descriptionLong,
      });
    },
  };
}

function setup() {
  const ai = testDeps();
  const store = memoryDraftStore();
  const contexts: [VoiceLocale, VoiceLocale][] = [];
  const deps: TranslatorDeps = {
    ai,
    store,
    context: async (from, to) => {
      contexts.push([from, to]);
      return {
        voice: defaultVoice(to),
        glossary: [{ ro: 'rucsac', hu: 'hátizsák', en: 'backpack' }],
        glossaryLocales: [from, to],
        examples: [],
      } as never;
    },
    voice: async (l) => defaultVoice(l),
    now: () => new Date('2026-12-10T10:00:00Z'),
  };
  return { ai, store, deps, contexts };
}

const SRC = {
  name: 'Rucsac de oraș',
  descriptionShort: null,
  descriptionLong: '<p>Rucsac <strong>impermeabil</strong>.</p>',
};
const req = (entityId = 'p1', to: VoiceLocale = 'hu') => ({
  entityId,
  from: 'ro' as const,
  to,
  source: SRC,
});

describe('requestProductTranslations (now)', () => {
  it('translates at once into a ready draft with the markup restored', async () => {
    const { deps, store, ai } = setup();
    const r = await requestProductTranslations([req()], { now: true, deps });
    expect(r).toMatchObject({ created: 1, stopped: null, failed: 0 });
    expect(store.rows[0]).toMatchObject({
      status: 'ready',
      locale: 'hu',
      name: 'HU: Rucsac de oraș',
      descriptionShort: null,
      descriptionLong: 'HU: <p>Rucsac <strong>impermeabil</strong>.</p>',
    });
    expect(ai.provider.calls[0]!.user).toContain('⟦0⟧Rucsac ⟦1⟧impermeabil⟦2⟧.⟦3⟧');
    expect(ai.provider.calls[0]!.user).not.toContain('<strong>');
  });

  it('asks for the context of both languages and uses the translation route (Sonnet)', async () => {
    const { deps, ai, contexts } = setup();
    await requestProductTranslations([req()], { now: true, deps });
    expect(contexts).toEqual([['ro', 'hu']]);
    expect(ai.provider.calls[0]!.model).toBe('claude-sonnet-5-5');
  });

  it('skips a product that already has an open draft for the language', async () => {
    const { deps, store } = setup();
    await requestProductTranslations([req()], { now: true, deps });
    const again = await requestProductTranslations([req(), req('p2')], { now: true, deps });
    expect(again.skipped.open).toBe(1);
    expect(again.created).toBe(1);
    expect(store.rows).toHaveLength(2);
  });

  it('skips sources without a name and sources that already contain the token brackets', async () => {
    const { deps, store } = setup();
    const r = await requestProductTranslations(
      [
        { ...req('a'), source: { name: '  ' } },
        { ...req('b'), source: { name: 'x ⟦1⟧' } },
      ],
      { now: true, deps },
    );
    expect(r).toMatchObject({ created: 0, skipped: { empty: 1, unprotectable: 1 } });
    expect(store.rows).toHaveLength(0);
  });

  it('does nothing and creates no draft while no AI connection exists', async () => {
    const { deps, store, ai } = setup();
    ai.provider = null as never;
    const r = await requestProductTranslations([req()], { now: true, deps });
    expect(r).toMatchObject({ created: 0, stopped: 'not_connected' });
    expect(store.rows).toHaveLength(0);
  });

  it('creates no draft once the month budget is used up', async () => {
    const { deps, store, ai } = setup();
    ai.settings.budgetMicro = 0;
    const r = await requestProductTranslations([req()], { now: true, deps });
    expect(r).toMatchObject({ created: 0, stopped: 'budget_exhausted' });
    expect(store.rows).toHaveLength(0);
  });
});

describe('batch path', () => {
  it('leaves the draft pending until the batch is collected, then fills it', async () => {
    const { deps, store, ai } = setup();
    await requestProductTranslations([req('p1', 'hu'), req('p1', 'en')], { deps });
    expect(store.rows.map((r) => r.status)).toEqual(['pending', 'pending']);
    expect(await fillTranslationDrafts(deps)).toBe(0);
    await collectBatches(ai);
    expect(await fillTranslationDrafts(deps)).toBe(2);
    expect(store.rows.map((r) => r.status)).toEqual(['ready', 'ready']);
    expect(store.rows.map((r) => r.name)).toEqual(['HU: Rucsac de oraș', 'EN: Rucsac de oraș']);
  });

  it('fails the draft when its job failed', async () => {
    const { deps, store, ai } = setup();
    await requestProductTranslations([req()], { deps });
    ai.store.rows[0]!.status = 'FAILED';
    ai.store.rows[0]!.error = 'expired';
    await fillTranslationDrafts(deps);
    expect(store.rows[0]).toMatchObject({ status: 'failed', error: 'expired' });
  });

  it('fails the draft when the answer lost a tag token', async () => {
    const { deps, store, ai } = setup();
    await requestProductTranslations([req()], { deps });
    ai.store.rows[0]!.status = 'SUCCEEDED';
    ai.store.rows[0]!.output = {
      name: 'Városi hátizsák',
      descriptionShort: null,
      descriptionLong: 'Vízálló hátizsák ⟦0⟧',
    };
    await fillTranslationDrafts(deps);
    expect(store.rows[0]).toMatchObject({ status: 'failed', error: 'token_mismatch' });
  });
});

describe('approve and reject', () => {
  async function ready() {
    const s = setup();
    await requestProductTranslations([req()], { now: true, deps: s.deps });
    return s;
  }
  const edit = {
    name: 'Városi hátizsák',
    descriptionShort: null,
    descriptionLong: '<p>Vízálló <strong>hátizsák</strong>.</p>',
  };

  it('writes the translation with a slug from the name and marks it as AI text', async () => {
    const { deps, store } = await ready();
    const r = await approveDraft('d1', edit, 'admin1', deps);
    expect(r).toEqual({ ok: true, productId: 'p1' });
    expect(store.translations.get('p1:hu')).toEqual({
      slug: 'varosi-hatizsak',
      name: 'Városi hátizsák',
      descriptionLong: '<p>Vízálló <strong>hátizsák</strong>.</p>',
    });
    expect(store.rows[0]).toMatchObject({ status: 'approved', decidedBy: 'admin1' });
  });

  it('keeps the slug unique per language', async () => {
    const { deps, store } = await ready();
    store.translations.set('other:hu', {
      slug: 'varosi-hatizsak',
      name: 'x',
      descriptionLong: null,
    });
    await approveDraft('d1', edit, 'admin1', deps);
    expect(store.translations.get('p1:hu')!.slug).toBe('varosi-hatizsak-2');
  });

  it('keeps the slug of an existing translation row', async () => {
    const { deps, store } = await ready();
    store.translations.set('p1:hu', { slug: 'regi-slug', name: 'régi', descriptionLong: null });
    await approveDraft('d1', edit, 'admin1', deps);
    expect(store.translations.get('p1:hu')!.slug).toBe('regi-slug');
  });

  it('refuses an edit that changes the markup, an empty name, and a draft that is not ready', async () => {
    const { deps, store } = await ready();
    expect(await approveDraft('d1', { ...edit, descriptionLong: 'plain' }, 'a', deps)).toEqual({
      ok: false,
      code: 'markup_changed',
    });
    expect(await approveDraft('d1', { ...edit, name: ' ' }, 'a', deps)).toEqual({
      ok: false,
      code: 'name_required',
    });
    store.rows[0]!.status = 'pending';
    expect(await approveDraft('d1', edit, 'a', deps)).toEqual({ ok: false, code: 'not_ready' });
    expect(await approveDraft('nope', edit, 'a', deps)).toEqual({ ok: false, code: 'not_found' });
    expect(store.translations.size).toBe(0);
  });

  it('rejecting writes nothing and frees the product for a new request', async () => {
    const { deps, store } = await ready();
    expect(await rejectDraft('d1', 'admin1', deps)).toEqual({ ok: true });
    expect(store.translations.size).toBe(0);
    expect(await rejectDraft('d1', 'admin1', deps)).toEqual({ ok: false, code: 'not_ready' });
    const r = await requestProductTranslations([req()], { now: true, deps });
    expect(r.created).toBe(1);
  });
});

describe('toFieldSet in drafts', () => {
  it('is stored trimmed', () => {
    expect(toFieldSet({ name: ' a ' }).name).toBe('a');
  });
});
