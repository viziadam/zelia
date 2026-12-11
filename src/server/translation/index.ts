import { NoopTranslationProvider, type TranslationProvider } from './provider';

export type { TranslateRequest, TranslateResult, TranslationProvider } from './provider';
export { NoopTranslationProvider } from './provider';

let provider: TranslationProvider = new NoopTranslationProvider();

/** The active machine-translation provider (Noop until a real one is configured). */
export function getTranslationProvider(): TranslationProvider {
  return provider;
}

/** For tests and future provider wiring. */
export function setTranslationProvider(next: TranslationProvider): void {
  provider = next;
}
