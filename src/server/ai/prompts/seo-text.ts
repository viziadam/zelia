import type { VoiceLocale } from '@/domain/growth/brand-voice';

/** Shortens a text to the last whole word that fits `max` characters. */
export function clip(text: string, max: number): string {
  if (Array.from(text).length <= max) return text;
  const cut = Array.from(text).slice(0, max).join('');
  const space = cut.lastIndexOf(' ');
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.-]+$/, '');
}

/** Pads a text with the filler sentences until it is at least `min` characters long, then clips it to `max`. */
export function fit(text: string, min: number, max: number, filler: readonly string[]): string {
  let out = text;
  for (const f of filler) {
    if (Array.from(out).length >= min) break;
    out = `${out} ${f}`;
  }
  return clip(out, max);
}

export const LANGUAGE: Record<VoiceLocale, string> = {
  ro: 'Romanian',
  hu: 'Hungarian',
  en: 'English',
};

/** Neutral sentences the mock uses (no materials, colours, measures, prices or claims). */
export const MOCK_FILLER: Record<VoiceLocale, string[]> = {
  ro: [
    'Un model practic pentru drumurile de zi cu zi și pentru călătorii.',
    'Detaliile sunt prezentate clar pe pagina produsului.',
    'Comanda se livrează în toată România.',
  ],
  hu: [
    'Praktikus darab a mindennapokra és az utazásokhoz.',
    'A részletek a termékoldalon áttekinthetően szerepelnek.',
    'A rendelést egész Romániába szállítjuk.',
  ],
  en: [
    'A practical piece for everyday trips and for travelling.',
    'The details are laid out clearly on the product page.',
    'Orders are delivered all over Romania.',
  ],
};
