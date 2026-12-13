import type { Locale } from '@/domain/translations';

export type TranslateRequest = {
  /** Texts to translate, in order. */
  texts: readonly string[];
  from: Locale;
  to: Locale;
  /** Plain text or HTML (translators must keep tags and `{{variables}}` intact). */
  format: 'text' | 'html';
};

export type TranslateResult =
  { ok: true; texts: string[] } | { ok: false; reason: 'not_configured' | 'failed' };

/**
 * Machine-translation adapter (SPEC 3.3). Not wired into the admin UI yet: the first release has no
 * "translate" button. A real provider (e.g. DeepL) implements this interface later.
 */
export interface TranslationProvider {
  readonly id: string;
  /** True when the provider can be called (keys present). The UI shows the button only then. */
  isAvailable(): boolean;
  translate(request: TranslateRequest): Promise<TranslateResult>;
}

/** Default provider: never translates anything. */
export class NoopTranslationProvider implements TranslationProvider {
  readonly id = 'noop';
  isAvailable(): boolean {
    return false;
  }
  async translate(): Promise<TranslateResult> {
    return { ok: false, reason: 'not_configured' };
  }
}
