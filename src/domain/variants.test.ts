import { describe, expect, it } from 'vitest';
import { variantChoices, type VariantInfo } from './variants';

const v = (id: string, color: string, size: string | null, available = 5): VariantInfo => ({
  id,
  color,
  size,
  available,
});
const variants = [
  v('neg-s', 'negru', 'S'),
  v('neg-m', 'negru', 'M', 0),
  v('alb-s', 'albastru', 'S'),
  v('alb-m', 'albastru', 'M'),
  v('bej-m', 'bej', 'M'),
];

describe('variantChoices', () => {
  it('lists every colour once and marks the current one', () => {
    const { colors } = variantChoices(variants, 'neg-s');
    expect(colors.map((c) => c.key)).toEqual(['negru', 'albastru', 'bej']);
    expect(colors.find((c) => c.active)!.key).toBe('negru');
  });

  it('keeps the current size when switching colour, else falls back', () => {
    const { colors } = variantChoices(variants, 'neg-s');
    expect(colors.find((c) => c.key === 'albastru')!.targetId).toBe('alb-s');
    expect(colors.find((c) => c.key === 'bej')!.targetId).toBe('bej-m'); // bej has no S
  });

  it('lists the sizes of the current colour with sold-out flags', () => {
    const { sizes } = variantChoices(variants, 'neg-s');
    expect(sizes).toEqual([
      { key: 'S', targetId: 'neg-s', active: true, soldOut: false },
      { key: 'M', targetId: 'neg-m', active: false, soldOut: true },
    ]);
  });

  it('flags a colour whose target variant is sold out', () => {
    const { colors } = variantChoices([v('a-m', 'a', 'M', 0), v('b-m', 'b', 'M')], 'b-m');
    expect(colors.find((c) => c.key === 'a')!.soldOut).toBe(true);
  });

  it('has no size choices for products without sizes', () => {
    expect(variantChoices([v('x', 'negru', null), v('y', 'bej', null)], 'x').sizes).toEqual([]);
  });

  it('returns nothing for an unknown current variant', () => {
    expect(variantChoices(variants, 'nope')).toEqual({ colors: [], sizes: [] });
  });
});
