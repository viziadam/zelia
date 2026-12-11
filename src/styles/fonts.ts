import localFont from 'next/font/local';

// Self-hosted (no Google CDN). Latin and latin-ext files are separate families that chain via
// CSS font-family fallback, so Romanian diacritics (ă â î ș ț) always render in the brand font. The ext files
// are preloaded too: otherwise the browser finds out it needs them only after the first paint, and the late
// swap pushes LCP out (Lighthouse, S3.7).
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
});

export const fontVariables = [
  interLatin.variable,
  interExt.variable,
  fraunces.variable,
  frauncesExt.variable,
].join(' ');
