import { afterEach, describe, expect, it } from 'vitest';
import {
  NoopTranslationProvider,
  getTranslationProvider,
  setTranslationProvider,
  type TranslationProvider,
} from './index';

describe('translation provider', () => {
  afterEach(() => setTranslationProvider(new NoopTranslationProvider()));

  it('defaults to the noop provider, which is unavailable and translates nothing', async () => {
    const p = getTranslationProvider();
    expect(p.id).toBe('noop');
    expect(p.isAvailable()).toBe(false);
    expect(await p.translate({ texts: ['Geantă'], from: 'ro', to: 'hu', format: 'text' })).toEqual({
      ok: false,
      reason: 'not_configured',
    });
  });

  it('can be replaced by another provider', async () => {
    const upper: TranslationProvider = {
      id: 'upper',
      isAvailable: () => true,
      translate: async (r) => ({ ok: true, texts: r.texts.map((t) => t.toUpperCase()) }),
    };
    setTranslationProvider(upper);
    expect(getTranslationProvider().id).toBe('upper');
    expect(
      await getTranslationProvider().translate({
        texts: ['a'],
        from: 'ro',
        to: 'en',
        format: 'text',
      }),
    ).toEqual({ ok: true, texts: ['A'] });
  });
});
