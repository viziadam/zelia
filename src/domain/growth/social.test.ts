import { describe, expect, it } from 'vitest';
import {
  MAX_ATTEMPTS,
  PHOTO_BOX,
  afterFailure,
  canMovePost,
  hashtagLine,
  hashtagsIn,
  isPostEditable,
  overlaySvg,
  parseMetrics,
  publishDecision,
  saleLabel,
  validateCaption,
} from './social';

const NOW = new Date('2026-12-10T10:00:00Z');
const day = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const colors = { bg: '#fff', frame: '#111', text: '#222', muted: '#777', accent: '#a00' };

describe('state machine', () => {
  it('goes draft → scheduled → published, and a failed post can be reworked as a draft', () => {
    expect(canMovePost('draft', 'scheduled')).toBe(true);
    expect(canMovePost('scheduled', 'published')).toBe(true);
    expect(canMovePost('draft', 'published')).toBe(false);
    expect(canMovePost('published', 'draft')).toBe(false);
    expect(canMovePost('failed', 'draft')).toBe(true);
  });
  it('edits only a draft', () => {
    expect(isPostEditable('draft')).toBe(true);
    expect(isPostEditable('scheduled')).toBe(false);
  });
});

describe('caption', () => {
  it('needs text within the platform limit', () => {
    expect(validateCaption('instagram', '  ')).toBe('required');
    expect(validateCaption('instagram', 'x'.repeat(2200))).toBeNull();
    expect(validateCaption('instagram', 'x'.repeat(2201))).toBe('too_long');
    expect(validateCaption('facebook', 'x'.repeat(2001))).toBe('too_long');
  });
  it('allows at most 30 hashtags on Instagram', () => {
    const tags = Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' ');
    expect(validateCaption('instagram', tags)).toBe('too_many');
    expect(validateCaption('facebook', tags)).toBeNull();
    expect(hashtagsIn('Ă #geantă #voiaj_2026 text')).toEqual(['#geantă', '#voiaj_2026']);
  });
  it('builds a clean hashtag line', () => {
    expect(hashtagLine(['#Voiaj', 'voiaj', 'geanta de mână', '#a-b'], 3)).toBe(
      '#Voiaj #voiaj #geantademână',
    );
  });
});

describe('price label (Omnibus)', () => {
  it('shows only the price when it did not drop', () => {
    const l = saleLabel([{ priceBani: 19999, effectiveFrom: day(100) }], NOW)!;
    expect(l).toEqual({ priceBani: 19999, referenceBani: null, percent: null });
  });
  it('shows the percent against the lowest price of the 30 days before the reduction, rounded down', () => {
    const l = saleLabel(
      [
        { priceBani: 25000, effectiveFrom: day(90) },
        { priceBani: 22000, effectiveFrom: day(20) },
        { priceBani: 19999, effectiveFrom: day(2) },
      ],
      NOW,
    )!;
    expect(l.referenceBani).toBe(22000);
    expect(l.percent).toBe(9);
  });
  it('does not claim a reduction when the price went up', () => {
    const l = saleLabel(
      [
        { priceBani: 10000, effectiveFrom: day(20) },
        { priceBani: 12000, effectiveFrom: day(2) },
      ],
      NOW,
    )!;
    expect(l.percent).toBeNull();
  });
  it('has no label without a price', () => expect(saleLabel([], NOW)).toBeNull());
});

describe('image overlay', () => {
  it('shows brand and real price in the language of the post', () => {
    const svg = overlaySvg({
      locale: 'ro',
      brand: 'Zellia & Co',
      label: { priceBani: 19999, referenceBani: null, percent: null },
      colors,
    });
    expect(svg).toContain('199,99 lei');
    expect(svg).toContain('Zellia &amp; Co');
    expect(svg).not.toContain('%');
    expect(svg).not.toContain('30');
  });
  it('adds percent and the 30-day price only for a valid reduction', () => {
    const svg = overlaySvg({
      locale: 'hu',
      brand: 'Zellia',
      label: { priceBani: 19999, referenceBani: 22000, percent: 9 },
      colors,
    });
    expect(svg).toContain('-9%');
    expect(svg).toContain('Az elmúlt 30 nap legalacsonyabb ára: 220,00 lej');
  });
  it('keeps the text out of the photo area', () => {
    expect(PHOTO_BOX.top + PHOTO_BOX.height).toBeLessThan(880 - 44);
  });
});

describe('publishing', () => {
  it('waits when the limit is used up', () => {
    expect(publishDecision({ usage: 24, total: 25 })).toBe('go');
    expect(publishDecision({ usage: 25, total: 25 })).toBe('wait');
  });
  it('retries twice with a pause, then gives up', () => {
    const r1 = afterFailure(1, NOW);
    expect(r1).toEqual({ status: 'scheduled', retryAt: new Date('2026-12-10T10:10:00Z') });
    expect(afterFailure(2, NOW)).toEqual({
      status: 'scheduled',
      retryAt: new Date('2026-12-10T10:30:00Z'),
    });
    expect(afterFailure(MAX_ATTEMPTS, NOW)).toEqual({ status: 'failed' });
  });
  it('reads metrics defensively', () => {
    expect(parseMetrics({ reach: 10.7, likes: -1, comments: 'x' })).toEqual({
      reach: 10,
      likes: 0,
      comments: 0,
      shares: 0,
    });
  });
});
