import { describe, expect, it } from 'vitest';
import { activeBlocks, parseLinkSpec, type BlockLike } from './home-blocks';

const now = new Date('2026-12-11T10:00:00Z');
const b = (type: string, position: number, over: Partial<BlockLike> = {}): BlockLike => ({
  type,
  position,
  enabled: true,
  startsAt: null,
  endsAt: null,
  ...over,
});

describe('activeBlocks', () => {
  it('orders by position', () => {
    expect(
      activeBlocks([b('usp', 3), b('hero', 1), b('promotions', 2)], now).map((x) => x.type),
    ).toEqual(['hero', 'promotions', 'usp']);
  });
  it('drops disabled, unknown and out-of-schedule blocks', () => {
    const list = [
      b('hero', 1, { enabled: false }),
      b('mystery', 2),
      b('usp', 3, { startsAt: new Date('2026-12-12T00:00:00Z') }),
      b('promotions', 4, { endsAt: new Date('2026-12-10T00:00:00Z') }),
      b('new_products', 5, {
        startsAt: new Date('2026-12-01T00:00:00Z'),
        endsAt: new Date('2026-12-31T00:00:00Z'),
      }),
    ];
    expect(activeBlocks(list, now).map((x) => x.type)).toEqual(['new_products']);
  });
  it('keeps the input order for equal positions', () => {
    expect(activeBlocks([b('usp', 1), b('hero', 1)], now).map((x) => x.type)).toEqual([
      'usp',
      'hero',
    ]);
  });
});

describe('parseLinkSpec', () => {
  it('parses category links with an optional query', () => {
    expect(parseLinkSpec('category:suitcases')).toEqual({
      kind: 'category',
      key: 'suitcases',
      query: undefined,
    });
    expect(parseLinkSpec('category:suitcases?stoc=1')).toEqual({
      kind: 'category',
      key: 'suitcases',
      query: 'stoc=1',
    });
  });
  it('parses known routes only', () => {
    expect(parseLinkSpec('route:/promotions')).toEqual({ kind: 'route', path: '/promotions' });
    expect(parseLinkSpec('route:/admin')).toBeNull();
  });
  it('rejects anything else', () => {
    expect(parseLinkSpec('https://evil.example')).toBeNull();
    expect(parseLinkSpec('category:../x')).toBeNull();
    expect(parseLinkSpec(null)).toBeNull();
  });
});
