/**
 * Brand voice, glossary and few-shot examples for the AI prompts (SPEC-GROWTH ch. 5, S7.2). Pure: parsing of
 * stored settings, the deterministic text blocks that go into the cached prompt prefix, and the choice of the
 * owner's own corrections as examples.
 */

export const VOICE_LOCALES = ['ro', 'hu', 'en'] as const;
export type VoiceLocale = (typeof VOICE_LOCALES)[number];
export const isVoiceLocale = (v: unknown): v is VoiceLocale =>
  VOICE_LOCALES.includes(v as VoiceLocale);

/** The content channels of SPEC-GROWTH `ContentDraft`. */
export const CHANNELS = [
  'product_copy',
  'category_text',
  'meta',
  'page',
  'guide',
  'email',
  'social_fb',
  'social_ig',
  'ad_google',
  'ad_meta',
] as const;
export type Channel = (typeof CHANNELS)[number];
export const isChannel = (v: unknown): v is Channel => CHANNELS.includes(v as Channel);

export type BrandVoice = {
  locale: VoiceLocale;
  tone: string;
  /** ro: `tu` (TODO(owner-decision)), hu: `tegezés`, en: `you`. */
  addressForm: string;
  doList: string[];
  dontList: string[];
  /** Words and claims that must never appear (checked deterministically by the quality gate, S7.3). */
  bannedPhrases: string[];
  /** The typical "AI-sounding" phrases of the language. */
  aiCliches: string[];
  /** Approved sample texts per channel (3-6 each). */
  examples: Partial<Record<Channel, string[]>>;
};

/** One glossary row: the same concept in every language, so translations stay consistent. */
export type GlossaryRow = Record<VoiceLocale, string>;

const MAX_LIST = 200;
const MAX_ITEM = 300;

const DEFAULTS: Record<VoiceLocale, BrandVoice> = {
  ro: {
    locale: 'ro',
    tone: 'Cald, concret și încrezător; propoziții scurte; fără exagerări.',
    addressForm: 'tu',
    doList: [
      'Spune concret ce este produsul și pentru ce se potrivește',
      'Folosește cifre reale: dimensiuni, greutate, materiale',
    ],
    dontList: ['Superlative fără acoperire', 'Promisiuni care nu pot fi verificate'],
    bannedPhrases: [],
    aiCliches: [
      'în era digitală',
      'descoperă universul',
      'în lumea de astăzi',
      'bun venit în lumea',
      'nu este doar',
      'ridică la nivelul următor',
      'experiență de neuitat',
      'soluția perfectă',
      'alegerea perfectă',
      'îți va schimba viața',
    ],
    examples: {},
  },
  hu: {
    locale: 'hu',
    tone: 'Közvetlen, konkrét és magabiztos; rövid mondatok; túlzások nélkül.',
    addressForm: 'tegezés',
    doList: [
      'Mondd meg konkrétan, mi a termék és kinek való',
      'Valós adatokat használj: méret, súly, anyag',
    ],
    dontList: ['Fedezet nélküli felsőfokok', 'Ellenőrizhetetlen ígéretek'],
    bannedPhrases: [],
    aiCliches: [
      'nem csupán',
      'a tökéletes választás',
      'a mai rohanó világban',
      'fedezd fel a világát',
      'emeld új szintre',
      'felejthetetlen élmény',
      'páratlan minőség',
      'a digitális korban',
      'egy teljesen új dimenzió',
      'soha nem látott',
    ],
    examples: {},
  },
  en: {
    locale: 'en',
    tone: 'Direct, concrete and confident; short sentences; no hype.',
    addressForm: 'you',
    doList: [
      'Say plainly what the product is and who it suits',
      'Use real facts: size, weight, materials',
    ],
    dontList: ['Superlatives without proof', 'Promises that cannot be checked'],
    bannedPhrases: [],
    aiCliches: [
      'elevate',
      'seamless',
      "in today's fast-paced world",
      'unlock',
      'game-changer',
      'delve',
      'tapestry',
      'crafted to perfection',
      'take it to the next level',
      'look no further',
    ],
    examples: {},
  },
};

export const defaultVoice = (locale: VoiceLocale): BrandVoice => structuredClone(DEFAULTS[locale]);

export const DEFAULT_GLOSSARY: GlossaryRow[] = [
  { ro: 'bagaj de mână', hu: 'kézipoggyász', en: 'cabin bag' },
  { ro: 'valiză', hu: 'bőrönd', en: 'suitcase' },
  { ro: 'rucsac', hu: 'hátizsák', en: 'backpack' },
  { ro: 'geantă de voiaj', hu: 'utazótáska', en: 'travel bag' },
  { ro: 'troler', hu: 'gurulós bőrönd', en: 'trolley case' },
];

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Lines of a textarea as a list: trimmed, no empties, no duplicates (case-insensitive), capped. */
export function listFromText(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const item = raw.trim().slice(0, MAX_ITEM);
    const key = item.toLowerCase();
    if (!item || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= MAX_LIST) break;
  }
  return out;
}

const strings = (v: unknown): string[] | null =>
  Array.isArray(v)
    ? listFromText(v.filter((x): x is string => typeof x === 'string').join('\n'))
    : null;

/** A stored row merged over the defaults, so a half-filled or damaged row never breaks the prompts. */
export function parseBrandVoice(locale: VoiceLocale, raw: unknown): BrandVoice {
  const base = defaultVoice(locale);
  if (!isRecord(raw)) return base;
  const text = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim() ? v.trim().slice(0, 1000) : fallback;
  const examples: BrandVoice['examples'] = {};
  if (isRecord(raw.examples))
    for (const [ch, list] of Object.entries(raw.examples)) {
      const items = isChannel(ch) ? strings(list) : null;
      if (items?.length) examples[ch as Channel] = items.map((s) => s.slice(0, 2000));
    }
  return {
    locale,
    tone: text(raw.tone, base.tone),
    addressForm: text(raw.addressForm, base.addressForm),
    doList: strings(raw.doList) ?? base.doList,
    dontList: strings(raw.dontList) ?? base.dontList,
    bannedPhrases: strings(raw.bannedPhrases) ?? base.bannedPhrases,
    aiCliches: strings(raw.aiCliches) ?? base.aiCliches,
    examples,
  };
}

/** Stored glossary rows (every language filled); nothing stored means the defaults, an empty list stays empty. */
export function parseGlossary(raw: unknown): GlossaryRow[] {
  if (!Array.isArray(raw)) return structuredClone(DEFAULT_GLOSSARY);
  const rows: GlossaryRow[] = [];
  for (const r of raw) {
    if (!isRecord(r)) continue;
    const row = {} as GlossaryRow;
    let ok = true;
    for (const l of VOICE_LOCALES) {
      const v = typeof r[l] === 'string' ? (r[l] as string).trim().slice(0, 120) : '';
      if (!v) ok = false;
      row[l] = v;
    }
    if (ok) rows.push(row);
    if (rows.length >= MAX_LIST) break;
  }
  return rows;
}

const bullets = (items: string[]) => items.map((i) => `- ${i}`).join('\n');

/** The voice as prompt text. The same voice always renders the same bytes (it sits in the cached prefix). */
export function renderVoiceBlock(v: BrandVoice): string {
  const parts = [
    `BRAND VOICE (${v.locale})`,
    `Tone: ${v.tone}`,
    `Address the reader: ${v.addressForm}`,
  ];
  if (v.doList.length) parts.push(`Do:\n${bullets(v.doList)}`);
  if (v.dontList.length) parts.push(`Do not:\n${bullets(v.dontList)}`);
  if (v.bannedPhrases.length)
    parts.push(`Never use these words or claims:\n${bullets(v.bannedPhrases)}`);
  if (v.aiCliches.length)
    parts.push(`Avoid these stock phrases, they sound machine-written:\n${bullets(v.aiCliches)}`);
  return parts.join('\n');
}

export function renderGlossaryBlock(rows: GlossaryRow[], locales: readonly VoiceLocale[]): string {
  if (!rows.length || !locales.length) return '';
  const order = VOICE_LOCALES.filter((l) => locales.includes(l));
  const lines = rows.map((r) => `- ${order.map((l) => `${l}: ${r[l]}`).join(' | ')}`);
  return `GLOSSARY (use exactly these terms)\n${lines.join('\n')}`;
}

export function renderExamplesBlock(examples: string[]): string {
  if (!examples.length) return '';
  return `APPROVED EXAMPLES (match the style, do not copy the words)\n${examples.map((e, i) => `${i + 1}. ${e}`).join('\n')}`;
}

export type EditExample = {
  channel: string;
  locale: string;
  before: string;
  after: string;
  createdAt: Date;
};

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** A manual correction worth learning from: not empty, and more than whitespace changed. */
export function isMeaningfulEdit(before: string, after: string): boolean {
  const a = squash(after);
  return a !== '' && a !== squash(before);
}

/** The few-shot examples: the newest corrections for the channel and language, then approved samples. */
export function selectExamples(
  feedback: EditExample[],
  approved: string[],
  opts: { channel: string; locale: string; limit?: number },
): string[] {
  const limit = opts.limit ?? 3;
  const out: string[] = [];
  const add = (s: string) => {
    const t = s.trim();
    if (t && !out.includes(t) && out.length < limit) out.push(t);
  };
  [...feedback]
    .filter(
      (f) =>
        f.channel === opts.channel &&
        f.locale === opts.locale &&
        isMeaningfulEdit(f.before, f.after),
    )
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .forEach((f) => add(f.after));
  approved.forEach(add);
  return out;
}

export type VoiceFormParse =
  { ok: true; value: BrandVoice } | { ok: false; errors: Record<string, 'too_long'> };

/** The brand-voice form of one language: textareas hold one entry per line; fields `examples.<channel>`. */
export function parseVoiceForm(locale: VoiceLocale, f: Record<string, string>): VoiceFormParse {
  const errors: Record<string, 'too_long'> = {};
  const tone = (f.tone ?? '').trim();
  const addressForm = (f.addressForm ?? '').trim();
  if (tone.length > 1000) errors.tone = 'too_long';
  if (addressForm.length > 100) errors.addressForm = 'too_long';
  const examples: BrandVoice['examples'] = {};
  for (const ch of CHANNELS) {
    const items = listFromText(f[`examples.${ch}`] ?? '').map((s) => s.slice(0, 2000));
    if (items.length) examples[ch] = items;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  const base = defaultVoice(locale);
  return {
    ok: true,
    value: {
      locale,
      tone: tone || base.tone,
      addressForm: addressForm || base.addressForm,
      doList: listFromText(f.doList ?? ''),
      dontList: listFromText(f.dontList ?? ''),
      bannedPhrases: listFromText(f.bannedPhrases ?? ''),
      aiCliches: listFromText(f.aiCliches ?? ''),
      examples,
    },
  };
}

/** The glossary form: rows `g.<i>.<locale>`; a row needs every language, a fully empty row is just unused. */
export function parseGlossaryForm(
  f: Record<string, string>,
): { ok: true; rows: GlossaryRow[] } | { ok: false; errors: Record<string, 'required'> } {
  const errors: Record<string, 'required'> = {};
  const rows: GlossaryRow[] = [];
  const indexes = new Set(
    Object.keys(f)
      .map((k) => /^g\.(\d+)\./.exec(k)?.[1])
      .filter((x): x is string => !!x),
  );
  for (const i of [...indexes].sort((a, b) => Number(a) - Number(b))) {
    const row = {} as GlossaryRow;
    let filled = 0;
    for (const l of VOICE_LOCALES) {
      row[l] = (f[`g.${i}.${l}`] ?? '').trim().slice(0, 120);
      if (row[l]) filled += 1;
    }
    if (filled === 0) continue;
    if (filled < VOICE_LOCALES.length) {
      for (const l of VOICE_LOCALES) if (!row[l]) errors[`g.${i}.${l}`] = 'required';
      continue;
    }
    rows.push(row);
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, rows: rows.slice(0, MAX_LIST) };
}
