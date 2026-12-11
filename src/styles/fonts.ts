import localFont from 'next/font/local';

// Self-hosted (no Google CDN). Latin and latin-ext files are separate families that chain via
// CSS font-family fallback, so Romanian diacritics (ă â î ș ț) always render in the brand font.
const interLatin = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-inter-latin',
  display: 'swap',
});
const interExt = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-inter-ext',
  display: 'swap',
  preload: false,
});
const fraunces = localFont({
  src: '../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-fraunces-latin',
  display: 'swap',
});
const frauncesExt = localFont({
  src: '../../node_modules/@fontsource-variable/fraunces/files/fraunces-latin-ext-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-fraunces-ext',
  display: 'swap',
  preload: false,
});

export const fontVariables = [
  interLatin.variable,
  interExt.variable,
  fraunces.variable,
  frauncesExt.variable,
].join(' ');
