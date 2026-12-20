import { describe, expect, it } from 'vitest';
import {
  merchantMetricRows,
  parseMerchantProducts,
  summarizeMerchant,
  type MerchantProduct,
} from './merchant';

const raw = {
  products: [
    {
      name: 'accounts/123/products/ro~RO~TR-1',
      offerId: 'TR-1',
      contentLanguage: 'ro',
      feedLabel: 'RO',
      productStatus: {
        destinationStatuses: [
          { reportingContext: 'SHOPPING_ADS', approvedCountries: ['RO'], disapprovedCountries: [] },
        ],
        itemLevelIssues: [],
      },
    },
    {
      name: 'accounts/123/products/ro~RO~TR-2',
      offerId: 'TR-2',
      contentLanguage: 'ro',
      productStatus: {
        destinationStatuses: [{ reportingContext: 'SHOPPING_ADS', disapprovedCountries: ['RO'] }],
        itemLevelIssues: [
          {
            code: 'image_link_broken',
            severity: 'DISAPPROVED',
            attribute: 'image_link',
            description: 'Invalid image [image_link]',
            resolution: 'merchant_action',
            documentation: 'https://support.google.com/merchants/answer/6098295',
          },
        ],
      },
    },
    {
      name: 'accounts/123/products/ro~RO~TR-3',
      productStatus: {
        destinationStatuses: [{ approvedCountries: ['RO'] }],
        itemLevelIssues: [
          {
            code: 'missing_gtin',
            severity: 'DEMOTED',
            attribute: 'gtin',
            description: 'Missing GTIN',
          },
        ],
      },
    },
    // Not yet processed: no status at all.
    { name: 'accounts/123/products/ro~RO~TR-4', offerId: 'TR-4' },
    // Garbage is skipped, never thrown on.
    { nope: true },
    null,
  ],
};

describe('parseMerchantProducts', () => {
  const list = parseMerchantProducts(raw);
  it('reads the offer id (from the name when the field is missing), language and issues', () => {
    expect(list.map((p) => p.offerId)).toEqual(['TR-1', 'TR-2', 'TR-3', 'TR-4']);
    const p2 = list[1]!;
    expect(p2.locale).toBe('ro');
    expect(p2.issues).toEqual([
      {
        code: 'image_link_broken',
        severity: 'disapproved',
        attribute: 'image_link',
        description: 'Invalid image [image_link]',
        resolution: 'merchant_action',
        documentation: 'https://support.google.com/merchants/answer/6098295',
      },
    ]);
  });
  it('derives the status: disapproved, demoted, approved, pending', () => {
    expect(list.map((p) => p.status)).toEqual(['approved', 'disapproved', 'demoted', 'pending']);
  });
  it('only accepts https documentation links', () => {
    const [p] = parseMerchantProducts({
      products: [
        {
          offerId: 'X',
          productStatus: {
            itemLevelIssues: [
              { code: 'c', severity: 'DEMOTED', documentation: 'javascript:alert(1)' },
            ],
          },
        },
      ],
    });
    expect(p!.issues[0]!.documentation).toBeNull();
  });
  it('returns nothing for a malformed body', () => {
    expect(parseMerchantProducts(null)).toEqual([]);
    expect(parseMerchantProducts({ products: 'x' })).toEqual([]);
  });
});

describe('summarizeMerchant', () => {
  const list: MerchantProduct[] = parseMerchantProducts(raw);
  it('counts every status once and the products with errors', () => {
    expect(summarizeMerchant(list)).toEqual({
      total: 4,
      approved: 1,
      demoted: 1,
      disapproved: 1,
      pending: 1,
      productErrors: 1,
    });
  });
  it('the counts add up to the total', () => {
    const s = summarizeMerchant(list);
    expect(s.approved + s.demoted + s.disapproved + s.pending).toBe(s.total);
  });
});

describe('merchantMetricRows', () => {
  it('has one row per metric, with productErrors for the anomaly rule', () => {
    const rows = merchantMetricRows(summarizeMerchant(parseMerchantProducts(raw)));
    expect(Object.fromEntries(rows.map((r) => [r.metric, r.value]))).toEqual({
      total: 4,
      approved: 1,
      demoted: 1,
      disapproved: 1,
      pending: 1,
      productErrors: 1,
    });
    expect(rows.every((r) => r.source === 'merchant' && r.dimsKey === '')).toBe(true);
  });
});
