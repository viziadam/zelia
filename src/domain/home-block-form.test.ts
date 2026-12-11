import { describe, expect, it } from 'vitest';
import {
  emptyBlockForm,
  emptyL3,
  mergeContent,
  moveInOrder,
  validateBlockForm,
  type BlockFormInput,
} from './home-block-form';
import { activeTopbarTexts } from './topbar';

const TZ = 'Europe/Bucharest';
const form = (type: Parameters<typeof emptyBlockForm>[0], over: Partial<BlockFormInput> = {}) => ({
  ...emptyBlockForm(type),
  ...over,
});

describe('validateBlockForm', () => {
  it('builds per-language content and typed config for a product block', () => {
    const r = validateBlockForm(
      'promotions',
      form('promotions', {
        l3: {
          title: { ro: 'Promoții', hu: 'Akciók', en: '' },
          viewAll: { ro: 'Vezi toate', hu: '', en: '' },
        },
        config: { count: '6', linkTo: 'route:/promotions', countdownEndsAt: '2030-03-04T10:00' },
      }),
      TZ,
    );
    expect(r.errors).toEqual({});
    expect(r.data?.config).toEqual({
      count: 6,
      linkTo: 'route:/promotions',
      countdownEndsAt: '2030-03-04T08:00:00.000Z',
    });
    expect(r.data?.content).toEqual({
      ro: { title: 'Promoții', viewAll: 'Vezi toate' },
      hu: { title: 'Akciók' },
      en: {},
    });
  });
  it('requires the Romanian text where the schema says so and bounds the numbers and links', () => {
    const r = validateBlockForm(
      'new_products',
      form('new_products', { config: { count: '40', linkTo: 'http://evil' } }),
      TZ,
    );
    expect(r.data).toBeNull();
    expect(r.errors).toEqual({
      'l3.title.ro': 'required',
      'config.count': 'out_of_range',
      'config.linkTo': 'invalid',
    });
  });
  it('validates the schedule', () => {
    expect(
      validateBlockForm(
        'newsletter',
        form('newsletter', {
          l3: { title: { ro: 'T', hu: '', en: '' }, text: emptyL3() },
          startsAt: '2030-03-05T10:00',
          endsAt: '2030-03-04T10:00',
        }),
        TZ,
      ).errors.endsAt,
    ).toBe('end_before_start');
  });
  it('category tiles need at least one category', () => {
    expect(validateBlockForm('category_tiles', form('category_tiles'), TZ).errors).toEqual({
      categories: 'required',
    });
    expect(
      validateBlockForm(
        'category_tiles',
        form('category_tiles', { categories: ['a', 'a', 'b'] }),
        TZ,
      ).data?.config,
    ).toEqual({ categoryKeys: ['a', 'b'] });
  });
  it('USP rows: a blank row is dropped, the Romanian title is required, unknown icons fall back', () => {
    const ok = validateBlockForm(
      'usp',
      form('usp', {
        items: [
          { icon: 'truck', title: { ro: 'Livrare', hu: 'Szállítás', en: '' }, text: emptyL3() },
          { icon: 'nope', title: emptyL3(), text: emptyL3() },
        ],
      }),
      TZ,
    );
    expect(ok.data?.content.ro.items).toEqual([{ icon: 'truck', title: 'Livrare', text: '' }]);
    expect(ok.data?.content.hu.items).toEqual([{ icon: 'truck', title: 'Szállítás', text: '' }]);
    const bad = validateBlockForm(
      'usp',
      form('usp', {
        items: [{ icon: 'truck', title: { ro: '', hu: 'Szállítás', en: '' }, text: emptyL3() }],
      }),
      TZ,
    );
    expect(bad.errors['items.0.title.ro']).toBe('required');
  });
});

describe('mergeContent', () => {
  it('uses the own text where present and Romanian elsewhere', () => {
    expect(
      mergeContent({ title: 'Promoții', viewAll: 'Vezi toate' }, { title: 'Akciók', viewAll: '' }),
    ).toEqual({ title: 'Akciók', viewAll: 'Vezi toate' });
  });
  it('matches USP rows by position and falls back per field', () => {
    const ro = {
      items: [
        { icon: 'truck', title: 'Livrare', text: 'Peste tot' },
        { icon: 'return', title: 'Retur', text: '' },
      ],
    };
    const hu = { items: [{ icon: 'truck', title: 'Szállítás', text: '' }] };
    expect(mergeContent(ro, hu)).toEqual({
      items: [
        { icon: 'truck', title: 'Szállítás', text: 'Peste tot' },
        { icon: 'return', title: 'Retur', text: '' },
      ],
    });
  });
});

describe('moveInOrder', () => {
  it('swaps with the neighbour and stays put at the ends', () => {
    expect(moveInOrder(['a', 'b', 'c'], 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(moveInOrder(['a', 'b', 'c'], 'b', 'down')).toEqual(['a', 'c', 'b']);
    expect(moveInOrder(['a', 'b', 'c'], 'a', 'up')).toEqual(['a', 'b', 'c']);
    expect(moveInOrder(['a', 'b', 'c'], 'c', 'down')).toEqual(['a', 'b', 'c']);
    expect(moveInOrder(['a'], 'zzz', 'up')).toEqual(['a']);
  });
});

describe('activeTopbarTexts', () => {
  const now = new Date('2026-12-11T10:00:00Z');
  const m = (position: number, texts: Record<string, string>, over = {}) => ({
    position,
    enabled: true,
    startsAt: null,
    endsAt: null,
    texts,
    ...over,
  });
  it('orders by position, honours the schedule and falls back to Romanian', () => {
    const list = [
      m(2, { ro: 'doi', hu: 'kettő' }),
      m(1, { ro: 'unu' }),
      m(3, { ro: 'ascuns' }, { enabled: false }),
      m(4, { ro: 'încă nu' }, { startsAt: new Date('2026-12-12T00:00:00Z') }),
      m(5, { ro: 'expirat' }, { endsAt: new Date('2026-12-11T10:00:00Z') }),
    ];
    expect(activeTopbarTexts(list, 'hu', now)).toEqual(['unu', 'kettő']);
    expect(activeTopbarTexts(list, 'ro', now)).toEqual(['unu', 'doi']);
  });
  it('is empty when nothing applies', () => {
    expect(activeTopbarTexts([], 'ro', now)).toEqual([]);
    expect(activeTopbarTexts([m(1, { ro: ' ' })], 'ro', now)).toEqual([]);
  });
});
