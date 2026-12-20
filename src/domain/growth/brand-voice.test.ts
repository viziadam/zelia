import { describe, expect, it } from 'vitest';
import {
  CHANNELS,
  DEFAULT_GLOSSARY,
  defaultVoice,
  isMeaningfulEdit,
  listFromText,
  parseBrandVoice,
  parseGlossary,
  parseGlossaryForm,
  parseVoiceForm,
  renderExamplesBlock,
  renderGlossaryBlock,
  renderVoiceBlock,
  selectExamples,
  type EditExample,
} from './brand-voice';

const edit = (after: string, day: number, channel = 'meta', locale = 'ro'): EditExample => ({
  channel,
  locale,
  before: 'raw ai text',
  after,
  createdAt: new Date(Date.UTC(2026, 11, day)),
});

describe('defaults', () => {
  it('has a voice with AI clichés and an address form for each language', () => {
    for (const l of ['ro', 'hu', 'en'] as const) {
      const v = defaultVoice(l);
      expect(v.locale).toBe(l);
      expect(v.aiCliches.length).toBeGreaterThanOrEqual(5);
      expect(v.tone).not.toBe('');
    }
    expect(defaultVoice('ro').addressForm).toBe('tu');
    expect(defaultVoice('hu').addressForm).toBe('tegezés');
    expect(defaultVoice('en').addressForm).toBe('you');
  });
  it('writes Romanian with comma-below diacritics only', () => {
    const all = JSON.stringify([defaultVoice('ro'), DEFAULT_GLOSSARY]);
    expect(all).not.toMatch(/[şţŞŢ]/);
  });
});

describe('listFromText', () => {
  it('splits lines, trims, drops empties and duplicates (case-insensitive), keeps the first spelling', () => {
    expect(listFromText(' a \n\nB\nb\n  \nA ')).toEqual(['a', 'B']);
  });
  it('caps the length of the list and of one entry', () => {
    expect(listFromText(Array.from({ length: 500 }, (_, i) => `x${i}`).join('\n'))).toHaveLength(
      200,
    );
    expect(listFromText('y'.repeat(900))[0]).toHaveLength(300);
  });
});

describe('parseBrandVoice', () => {
  it('fills the gaps of a stored row from the defaults', () => {
    const v = parseBrandVoice('hu', { tone: 'Közvetlen', bannedPhrases: ['olcsó', 5, ''] });
    expect(v.tone).toBe('Közvetlen');
    expect(v.bannedPhrases).toEqual(['olcsó']);
    expect(v.aiCliches).toEqual(defaultVoice('hu').aiCliches);
    expect(v.addressForm).toBe('tegezés');
  });
  it('survives garbage', () => {
    expect(parseBrandVoice('en', null)).toEqual(defaultVoice('en'));
    expect(parseBrandVoice('en', 'x')).toEqual(defaultVoice('en'));
    expect(parseBrandVoice('en', { examples: 'no' }).examples).toEqual({});
  });
  it('keeps examples per known channel only', () => {
    const v = parseBrandVoice('ro', {
      examples: { meta: ['One', ' '], bogus: ['x'], email: 'no' },
    });
    expect(v.examples).toEqual({ meta: ['One'] });
  });
});

describe('parseGlossary', () => {
  it('keeps rows with a term in every language', () => {
    expect(
      parseGlossary([
        { ro: 'valiză', hu: 'bőrönd', en: 'suitcase' },
        { ro: 'x', hu: '', en: 'y' },
        'junk',
      ]),
    ).toEqual([{ ro: 'valiză', hu: 'bőrönd', en: 'suitcase' }]);
  });
  it('falls back to the defaults when nothing is stored', () => {
    expect(parseGlossary(null)).toEqual(DEFAULT_GLOSSARY);
  });
  it('an explicitly empty glossary stays empty', () => {
    expect(parseGlossary([])).toEqual([]);
  });
});

describe('rendering is deterministic', () => {
  const voice = parseBrandVoice('ro', {
    tone: 'Cald',
    doList: ['concret'],
    dontList: ['exagerări'],
    bannedPhrases: ['gratis'],
  });
  it('renders the same text for equal input', () => {
    expect(renderVoiceBlock(voice)).toBe(renderVoiceBlock(structuredClone(voice)));
  });
  it('contains the voice, the banned phrases and the clichés to avoid', () => {
    const t = renderVoiceBlock(voice);
    expect(t).toContain('Cald');
    expect(t).toContain('gratis');
    expect(t).toContain(voice.aiCliches[0]);
  });
  it('the glossary block lists the term pairs of the languages asked for, in a fixed order', () => {
    const t = renderGlossaryBlock([{ ro: 'valiză', hu: 'bőrönd', en: 'suitcase' }], ['ro', 'hu']);
    expect(t).toContain('valiză');
    expect(t).toContain('bőrönd');
    expect(t).not.toContain('suitcase');
  });
  it('an empty glossary or example list renders an empty block', () => {
    expect(renderGlossaryBlock([], ['ro'])).toBe('');
    expect(renderExamplesBlock([])).toBe('');
  });
});

describe('selectExamples', () => {
  it('takes the three newest edits of the same channel and language', () => {
    const feedback = [
      edit('old', 1),
      edit('newest', 9),
      edit('other channel', 8, 'email'),
      edit('other language', 8, 'meta', 'hu'),
      edit('mid', 5),
      edit('newer', 7),
    ];
    expect(selectExamples(feedback, [], { channel: 'meta', locale: 'ro' })).toEqual([
      'newest',
      'newer',
      'mid',
    ]);
  });
  it('fills the rest from the approved examples, without duplicates', () => {
    const out = selectExamples(
      [edit('fixed', 3)],
      ['fixed', 'approved 1', 'approved 2', 'approved 3'],
      {
        channel: 'meta',
        locale: 'ro',
      },
    );
    expect(out).toEqual(['fixed', 'approved 1', 'approved 2']);
  });
  it('ignores edits that only changed whitespace or that emptied the text', () => {
    const f: EditExample[] = [{ ...edit('same', 4), before: 'same ' }, { ...edit('', 5) }];
    expect(selectExamples(f, [], { channel: 'meta', locale: 'ro' })).toEqual([]);
  });
  it('honours the limit', () => {
    expect(
      selectExamples([edit('a', 1), edit('b', 2)], [], { channel: 'meta', locale: 'ro', limit: 1 }),
    ).toEqual(['b']);
  });
});

describe('isMeaningfulEdit', () => {
  it('is false for no change and for whitespace-only changes', () => {
    expect(isMeaningfulEdit('Hello world', 'Hello world')).toBe(false);
    expect(isMeaningfulEdit('Hello  world\n', ' Hello world')).toBe(false);
  });
  it('is true for a changed word, and false for an empty result', () => {
    expect(isMeaningfulEdit('Hello world', 'Hello there')).toBe(true);
    expect(isMeaningfulEdit('Hello', '')).toBe(false);
  });
});

describe('channels', () => {
  it('lists the content channels of the spec', () => {
    expect(CHANNELS).toEqual(
      expect.arrayContaining(['meta', 'product_copy', 'email', 'social_ig']),
    );
  });
});

describe('parseVoiceForm', () => {
  it('turns the textareas into lists and keeps the defaults for an empty tone', () => {
    const r = parseVoiceForm('hu', {
      tone: '',
      addressForm: 'tegezés',
      doList: 'konkrét\n\nkonkrét\nrövid',
      dontList: '',
      bannedPhrases: 'ingyen\nolcsó',
      aiCliches: 'nem csupán',
      'examples.meta': 'Egy cím\nMásik cím',
      'examples.bogus': 'x',
    });
    if (!r.ok) throw new Error('expected ok');
    expect(r.value.tone).toBe(defaultVoice('hu').tone);
    expect(r.value.doList).toEqual(['konkrét', 'rövid']);
    expect(r.value.dontList).toEqual([]);
    expect(r.value.bannedPhrases).toEqual(['ingyen', 'olcsó']);
    expect(r.value.examples).toEqual({ meta: ['Egy cím', 'Másik cím'] });
  });
  it('refuses a too long tone', () => {
    expect(parseVoiceForm('en', { tone: 'x'.repeat(1001) })).toEqual({
      ok: false,
      errors: { tone: 'too_long' },
    });
  });
});

describe('parseGlossaryForm', () => {
  it('collects complete rows in order and ignores empty ones', () => {
    const r = parseGlossaryForm({
      'g.0.ro': 'valiză',
      'g.0.hu': 'bőrönd',
      'g.0.en': 'suitcase',
      'g.1.ro': '',
      'g.1.hu': '',
      'g.1.en': '',
      'g.2.ro': 'rucsac',
      'g.2.hu': 'hátizsák',
      'g.2.en': 'backpack',
    });
    expect(r).toEqual({
      ok: true,
      rows: [
        { ro: 'valiză', hu: 'bőrönd', en: 'suitcase' },
        { ro: 'rucsac', hu: 'hátizsák', en: 'backpack' },
      ],
    });
  });
  it('flags the missing languages of a half-filled row', () => {
    expect(parseGlossaryForm({ 'g.0.ro': 'valiză', 'g.0.hu': '', 'g.0.en': '' })).toEqual({
      ok: false,
      errors: { 'g.0.hu': 'required', 'g.0.en': 'required' },
    });
  });
  it('an all-empty form clears the glossary', () => {
    expect(parseGlossaryForm({ 'g.0.ro': '', 'g.0.hu': '', 'g.0.en': '' })).toEqual({
      ok: true,
      rows: [],
    });
  });
});
