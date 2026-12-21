import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv';
import {
  compariXml,
  escapeXml,
  feedIssues,
  feedKindForFile,
  googleMerchantXml,
  metaCsv,
  META_COLUMNS,
  plainText,
  splitPublishable,
  type FeedProduct,
} from './feeds';

const shop = {
  title: 'Shop',
  link: 'https://shop.test',
  description: 'Bags',
  currency: 'RON' as const,
};
const product = (over: Partial<FeedProduct> = {}): FeedProduct => ({
  id: 'p1',
  sku: 'TR-1',
  mpn: 'MPN-1',
  gtin: null,
  brand: 'Zellia',
  name: 'Troler "ABS" & cabină',
  description: '<p>Ușor și rezistent.</p><p>Roți duble.</p>',
  url: 'https://shop.test/p/troler',
  imageUrls: ['https://shop.test/files/a.jpg', 'https://shop.test/files/b.jpg'],
  priceBani: 34999,
  salePriceBani: null,
  availability: 'in_stock',
  categories: ['Călătorie', 'Trolere'],
  color: 'Albastru',
  size: 'S',
  material: 'Polipropilenă',
  groupId: 'g1',
  weightKg: 2.5,
  shippingBani: 1500,
  deliveryDays: { min: 2, max: 4 },
  ...over,
});

const parseXml = (xml: string) => {
  expect(XMLValidator.validate(xml)).toBe(true);
  return new XMLParser({ ignoreAttributes: false, parseTagValue: false }).parse(xml);
};

describe('text helpers', () => {
  it('escapes the five XML characters and drops control characters', () => {
    expect(escapeXml(`a & b < c > "d" 'e'\u0001`)).toBe(
      'a &amp; b &lt; c &gt; &quot;d&quot; &apos;e&apos;',
    );
  });
  it('turns HTML into plain text and truncates on a word', () => {
    expect(plainText('<p>One</p><p>Two&nbsp;three</p><br>four', 100)).toBe('One Two three four');
    const long = plainText('word '.repeat(100), 50);
    expect([...long].length).toBeLessThanOrEqual(50);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('issues and publishing', () => {
  it('lists what is wrong with a product', () => {
    expect(feedIssues(product())).toEqual([]);
    expect(feedIssues(product({ imageUrls: [] }))).toContain('no_image');
    expect(feedIssues(product({ imageUrls: ['https://x.test/a.svg'] }))).toEqual(['image_format']);
    expect(feedIssues(product({ description: '<p> </p>' }))).toContain('no_description');
    expect(feedIssues(product({ brand: ' ' }))).toContain('no_brand');
    expect(feedIssues(product({ mpn: null, gtin: null }))).toContain('no_identifier');
  });
  it('keeps blocked products out, but publishes warnings', () => {
    const { publishable, problems } = splitPublishable([
      product(),
      product({ id: 'p2', sku: 'X', imageUrls: [] }),
      product({ id: 'p3', sku: 'Y', mpn: null }),
    ]);
    expect(publishable.map((p) => p.id)).toEqual(['p1', 'p3']);
    expect(problems.map((p) => p.product.id)).toEqual(['p2', 'p3']);
  });
});

describe('Google Merchant feed', () => {
  it('is well-formed XML with the required fields', () => {
    const doc = parseXml(googleMerchantXml([product()], shop));
    const item = doc.rss.channel.item;
    expect(doc.rss['@_xmlns:g']).toBe('http://base.google.com/ns/1.0');
    expect(item['g:id']).toBe('TR-1');
    expect(item.title).toBe('Troler "ABS" & cabină');
    expect(item.description).toBe('Ușor și rezistent. Roți duble.');
    expect(item['g:price']).toBe('349.99 RON');
    expect(item['g:availability']).toBe('in_stock');
    expect(item['g:condition']).toBe('new');
    expect(item['g:image_link']).toBe('https://shop.test/files/a.jpg');
    expect(item['g:additional_image_link']).toBe('https://shop.test/files/b.jpg');
    expect(item['g:product_type']).toBe('Călătorie > Trolere');
    expect(item['g:shipping']['g:price']).toBe('15.00 RON');
    expect(item['g:identifier_exists']).toBeUndefined();
  });
  it('shows the sale price next to the regular one', () => {
    const item = parseXml(googleMerchantXml([product({ salePriceBani: 29999 })], shop)).rss.channel
      .item;
    expect(item['g:price']).toBe('349.99 RON');
    expect(item['g:sale_price']).toBe('299.99 RON');
  });
  it('declares a missing identifier and skips blocked products', () => {
    const doc = parseXml(
      googleMerchantXml(
        [product({ mpn: null }), product({ id: 'x', sku: 'NOIMG', imageUrls: [] })],
        shop,
      ),
    );
    expect(doc.rss.channel.item['g:identifier_exists']).toBe('no');
    expect(JSON.stringify(doc)).not.toContain('NOIMG');
  });
  it('marks an AI-written title and description with the digital source type', () => {
    const item = parseXml(
      googleMerchantXml([product({ aiTitle: true, aiDescription: true })], shop),
    ).rss.channel.item;
    expect(item['g:structured_title']['g:digital_source_type']).toBe('trained_algorithmic_media');
    expect(item['g:structured_title']['g:content']).toBe('Troler "ABS" & cabină');
    expect(item['g:structured_description']['g:digital_source_type']).toBe(
      'trained_algorithmic_media',
    );
    expect(item['g:structured_description']['g:content']).toBe('Ușor și rezistent. Roți duble.');
    // The plain attributes stay, so the feed is valid for readers that ignore the structured ones.
    expect(item.title).toBe('Troler "ABS" & cabină');
  });
  it('marks only the field that AI wrote, and nothing by default', () => {
    const only = parseXml(googleMerchantXml([product({ aiTitle: true })], shop)).rss.channel.item;
    expect(only['g:structured_title']).toBeDefined();
    expect(only['g:structured_description']).toBeUndefined();
    const none = parseXml(googleMerchantXml([product()], shop)).rss.channel.item;
    expect(none['g:structured_title']).toBeUndefined();
    expect(none['g:structured_description']).toBeUndefined();
  });
  it('an empty catalogue is still a valid feed', () => {
    expect(parseXml(googleMerchantXml([], shop)).rss.channel.title).toBe('Shop');
  });
});

describe('Meta catalog', () => {
  it('has one header and one row per product with matching column count', () => {
    const csv = metaCsv([product({ salePriceBani: 29999 })], shop);
    const { rows } = parseCsv(csv, ',');
    expect(rows[0]).toEqual([...META_COLUMNS]);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveLength(META_COLUMNS.length);
    const row = Object.fromEntries(META_COLUMNS.map((c, i) => [c, rows[1]![i]]));
    expect(row).toMatchObject({
      id: 'TR-1',
      availability: 'in stock',
      price: '349.99 RON',
      sale_price: '299.99 RON',
      item_group_id: 'g1',
      additional_image_link: 'https://shop.test/files/b.jpg',
    });
    expect(row.title).toBe('Troler "ABS" & cabină');
  });
  it('never starts a cell with a formula character', () => {
    const { rows } = parseCsv(metaCsv([product({ name: '=HYPERLINK("x")' })], shop), ',');
    expect(rows[1]![1]!.startsWith("'")).toBe(true);
  });
});

describe('compari.ro feed', () => {
  it('lists products in stock with price and delivery', () => {
    const doc = parseXml(compariXml([product({ salePriceBani: 29999 })]));
    const p = doc.products.product;
    expect(p.identifier).toBe('TR-1');
    expect(p.price).toBe('299.99');
    expect(p.delivery_time).toBe('2-4');
    expect(p.delivery_cost).toBe('15.00');
    expect(p.product_url).toBe('https://shop.test/p/troler');
  });
  it('leaves out products that are not in stock', () => {
    expect(compariXml([product({ availability: 'out_of_stock' })])).not.toContain('<product>');
  });
});

describe('feed files', () => {
  it('maps the file names to kinds', () => {
    expect(feedKindForFile('google.xml')).toBe('google');
    expect(feedKindForFile('meta.csv')).toBe('meta');
    expect(feedKindForFile('compari.xml')).toBe('compari');
    expect(feedKindForFile('other.xml')).toBeNull();
  });
});
