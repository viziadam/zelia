import localFont from 'next/font/local';

// Self-hosted (no Google CDN). The files are trimmed subsets built by `scripts/subset-fonts.sh` (~83 kB for both
// families, not ~205 kB). Latin and latin-ext files are separate families that chain via
// CSS font-family fallback, so Romanian diacritics (ă â î ș ț) always render in the brand font. The ext files
// are preloaded too: otherwise the browser finds out it needs them only after the first paint, and the late
// swap pushes LCP out (Lighthouse, S3.7).
const interLatin = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '100 900',
  variable: '--font-inter-latin',
  display: 'swap',
});
const interExt = localFont({
  src: './fonts/inter-ext.woff2',
  weight: '100 900',
  variable: '--font-inter-ext',
  display: 'swap',
});
const fraunces = localFont({
  src: './fonts/fraunces-latin.woff2',
  weight: '100 900',
  variable: '--font-fraunces-latin',
  display: 'swap',
});
const frauncesExt = localFont({
  src: './fonts/fraunces-ext.woff2',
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
