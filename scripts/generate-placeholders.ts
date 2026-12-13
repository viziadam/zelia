/** Writes public/placeholders/{kind}-{1..3}.svg: line-icon placeholders until real supplier photos exist. */
import { mkdirSync, writeFileSync } from 'node:fs';

const kinds: Record<string, string> = {
  bag: '<path d="M42 62c0-18 8-30 18-30s18 12 18 30"/><path d="M32 62h56l6 44H26z"/><path d="M34 78h52"/>',
  suitcase:
    '<rect x="34" y="34" width="52" height="82" rx="8"/><path d="M50 34v-8h20v8M49 48v56M60 48v56M71 48v56"/><circle cx="44" cy="124" r="3.5"/><circle cx="76" cy="124" r="3.5"/>',
  backpack:
    '<path d="M44 44c0-8 7-14 16-14s16 6 16 14"/><path d="M38 44h44a8 8 0 0 1 8 8v58a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V52a8 8 0 0 1 8-8z"/><rect x="44" y="82" width="32" height="22" rx="3"/>',
  cosmetic:
    '<rect x="26" y="58" width="68" height="46" rx="8"/><path d="M26 78h68M52 58v-6h16v6"/>',
};
const views = ['translate(0 0)', 'translate(-30 -22) scale(1.5)', 'rotate(-6 60 75)'];

mkdirSync(new URL('../public/placeholders/', import.meta.url), { recursive: true });
for (const [kind, body] of Object.entries(kinds)) {
  views.forEach((transform, i) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" width="480" height="600" fill="none" stroke="#B9AFA3" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g transform="${transform}">${body}</g></svg>\n`;
    writeFileSync(new URL(`../public/placeholders/${kind}-${i + 1}.svg`, import.meta.url), svg);
  });
}
console.log('placeholders written');
