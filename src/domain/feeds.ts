/** Product feeds (SPEC 5.11): Google Merchant (XML), Meta catalog (CSV) and compari.ro (XML). Pure and framework-free. */
import { toCsv } from './csv';
import { baniToDecimalString } from './vat';

export type FeedProduct = {
  id: string;
  sku: string;
  mpn: string | null;
  gtin: string | null;
  brand: string;
  name: string;
  /** Plain text; HTML and extra whitespace are removed when the feed is written. */
  description: string;
  /** Absolute URLs. */
  url: string;
  imageUrls: string[];
  /** The regular price, and the price in force when a promotion runs. */
  priceBani: number;
  salePriceBani: number | null;
  availability: 'in_stock' | 'out_of_stock';
  /** Category names from the root, e.g. ['Călătorie', 'Trolere']. */
  categories: string[];
  color: string | null;
  size: string | null;
  material: string | null;
  /** Colour/size variants of one model share this id. */
  groupId: string | null;
  weightKg: number | null;
  /** Delivery cost of the standard courier for this product, in bani. */
  shippingBani: number | null;
  deliveryDays: { min: number; max: number } | null;
  /** The name / the description in this language was written by AI: Google wants it marked. */
  aiTitle?: boolean;
  aiDescription?: boolean;
};

export type FeedShop = { title: string; link: string; description: string; currency: 'RON' };

export type FeedKind = 'google' | 'meta' | 'compari';

export const FEED_FILES: Record<FeedKind, { file: string; contentType: string; label: string }> = {
  google: {
    file: 'google.xml',
    contentType: 'application/xml; charset=utf-8',
    label: 'Google Merchant',
  },
  meta: { file: 'meta.csv', contentType: 'text/csv; charset=utf-8', label: 'Meta' },
  compari: {
    file: 'compari.xml',
    contentType: 'application/xml; charset=utf-8',
    label: 'compari.ro',
  },
};

export const feedKindForFile = (file: string): FeedKind | null =>
  (Object.keys(FEED_FILES) as FeedKind[]).find((k) => FEED_FILES[k].file === file) ?? null;

// ───────────── Text helpers ─────────────

/** Control characters other than tab/newline are illegal in XML 1.0 and are dropped. */

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

export const escapeXml = (s: string): string =>
  s
    .replace(CONTROL, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

/** Plain text of at most `max` characters: tags removed, entities of the common kind decoded, spaces collapsed. */
export function plainText(input: string, max: number): string {
  const text = input
    .replace(CONTROL, '')
    .replace(/<\s*(br|\/p|\/li|\/h[1-6])\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  const chars = [...text];
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export const GOOGLE_TITLE_MAX = 150;
export const GOOGLE_DESCRIPTION_MAX = 5000;

const money = (bani: number, currency: string) => `${baniToDecimalString(bani)} ${currency}`;

// ───────────── Problems ─────────────

export type FeedIssue =
  'no_image' | 'no_description' | 'no_brand' | 'no_identifier' | 'image_format';

/** Issues that keep a product out of the feeds (the channels reject such items). */
export const BLOCKING_ISSUES: readonly FeedIssue[] = ['no_image', 'no_description', 'no_brand'];

export function feedIssues(p: FeedProduct): FeedIssue[] {
  const issues: FeedIssue[] = [];
  if (!p.imageUrls.length) issues.push('no_image');
  else if (p.imageUrls.some((u) => /\.svg(\?|$)/i.test(u))) issues.push('image_format');
  if (!plainText(p.description, GOOGLE_DESCRIPTION_MAX)) issues.push('no_description');
  if (!p.brand.trim()) issues.push('no_brand');
  if (!p.gtin && !p.mpn) issues.push('no_identifier');
  return issues;
}

/** The products that can be published, and the ones left out with their reasons. */
export function splitPublishable(products: FeedProduct[]): {
  publishable: FeedProduct[];
  problems: { product: FeedProduct; issues: FeedIssue[] }[];
} {
  const publishable: FeedProduct[] = [];
  const problems: { product: FeedProduct; issues: FeedIssue[] }[] = [];
  for (const product of products) {
    const issues = feedIssues(product);
    if (issues.length) problems.push({ product, issues });
    if (!issues.some((i) => BLOCKING_ISSUES.includes(i))) publishable.push(product);
  }
  return { publishable, problems };
}

// ───────────── Google Merchant ─────────────

const tag = (name: string, value: string | number | null | undefined): string =>
  value === null || value === undefined || value === ''
    ? ''
    : `<${name}>${escapeXml(String(value))}</${name}>`;

/** Text written by AI goes in the structured attribute with its digital source type (Merchant Center requirement). */
export const AI_SOURCE_TYPE = 'trained_algorithmic_media';
const aiMarked = (name: string, text: string): string =>
  text
    ? `<${name}>${tag('g:digital_source_type', AI_SOURCE_TYPE)}${tag('g:content', text)}</${name}>`
    : '';

export function googleMerchantXml(products: FeedProduct[], shop: FeedShop): string {
  const items = splitPublishable(products)
    .publishable.map((p) => {
      const onSale = p.salePriceBani !== null && p.salePriceBani < p.priceBani;
      const [first, ...more] = p.imageUrls;
      const identifierMissing = !p.gtin && !p.mpn;
      return (
        '<item>' +
        tag('g:id', p.sku) +
        tag('title', plainText(p.name, GOOGLE_TITLE_MAX)) +
        (p.aiTitle ? aiMarked('g:structured_title', plainText(p.name, GOOGLE_TITLE_MAX)) : '') +
        tag('description', plainText(p.description, GOOGLE_DESCRIPTION_MAX)) +
        (p.aiDescription
          ? aiMarked('g:structured_description', plainText(p.description, GOOGLE_DESCRIPTION_MAX))
          : '') +
        tag('link', p.url) +
        tag('g:image_link', first) +
        more
          .slice(0, 10)
          .map((u) => tag('g:additional_image_link', u))
          .join('') +
        tag('g:availability', p.availability) +
        tag('g:price', money(p.priceBani, shop.currency)) +
        (onSale ? tag('g:sale_price', money(p.salePriceBani!, shop.currency)) : '') +
        tag('g:brand', p.brand) +
        tag('g:condition', 'new') +
        tag('g:gtin', p.gtin) +
        tag('g:mpn', p.mpn) +
        (identifierMissing ? tag('g:identifier_exists', 'no') : '') +
        tag('g:product_type', p.categories.join(' > ')) +
        tag('g:color', p.color) +
        tag('g:size', p.size) +
        tag('g:material', p.material) +
        tag('g:item_group_id', p.groupId) +
        (p.weightKg ? tag('g:product_weight', `${p.weightKg} kg`) : '') +
        (p.shippingBani !== null
          ? `<g:shipping>${tag('g:country', 'RO')}${tag('g:price', money(p.shippingBani, shop.currency))}</g:shipping>`
          : '') +
        '</item>'
      );
    })
    .join('\n');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n' +
    `${tag('title', shop.title)}\n${tag('link', shop.link)}\n${tag('description', shop.description)}\n` +
    `${items}${items ? '\n' : ''}</channel>\n</rss>\n`
  );
}

// ───────────── Meta catalog ─────────────

export const META_COLUMNS = [
  'id',
  'title',
  'description',
  'availability',
  'condition',
  'price',
  'sale_price',
  'link',
  'image_link',
  'additional_image_link',
  'brand',
  'gtin',
  'mpn',
  'item_group_id',
  'color',
  'size',
  'material',
  'product_type',
] as const;

export function metaCsv(products: FeedProduct[], shop: FeedShop): string {
  const rows = splitPublishable(products).publishable.map((p) => {
    const onSale = p.salePriceBani !== null && p.salePriceBani < p.priceBani;
    const [first, ...more] = p.imageUrls;
    return [
      p.sku,
      plainText(p.name, GOOGLE_TITLE_MAX),
      plainText(p.description, GOOGLE_DESCRIPTION_MAX),
      p.availability === 'in_stock' ? 'in stock' : 'out of stock',
      'new',
      money(p.priceBani, shop.currency),
      onSale ? money(p.salePriceBani!, shop.currency) : '',
      p.url,
      first ?? '',
      more.slice(0, 10).join(','),
      p.brand,
      p.gtin ?? '',
      p.mpn ?? '',
      p.groupId ?? '',
      p.color ?? '',
      p.size ?? '',
      p.material ?? '',
      p.categories.join(' > '),
    ];
  });
  return toCsv([[...META_COLUMNS], ...rows], { delimiter: ',', bom: false });
}

// ───────────── compari.ro ─────────────

// TODO(owner-decision): the compari.ro element names follow the public "products/product" format; check them against the
// partner account's own specification once it exists. Only products in stock are listed.
export function compariXml(products: FeedProduct[]): string {
  const items = splitPublishable(products)
    .publishable.filter((p) => p.availability === 'in_stock')
    .map((p) => {
      const price =
        p.salePriceBani !== null && p.salePriceBani < p.priceBani ? p.salePriceBani : p.priceBani;
      const days = p.deliveryDays;
      return (
        '<product>' +
        tag('identifier', p.sku) +
        tag('manufacturer', p.brand) +
        tag('name', plainText(p.name, 150)) +
        tag('category', p.categories.join(' > ')) +
        tag('product_url', p.url) +
        tag('price', baniToDecimalString(price)) +
        tag('description', plainText(p.description, 1000)) +
        tag('image_url', p.imageUrls[0]) +
        (days
          ? tag('delivery_time', days.min === days.max ? days.min : `${days.min}-${days.max}`)
          : '') +
        (p.shippingBani !== null ? tag('delivery_cost', baniToDecimalString(p.shippingBani)) : '') +
        tag('ean_code', p.gtin) +
        '</product>'
      );
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<products>\n${items}${items ? '\n' : ''}</products>\n`;
}

export function renderFeed(kind: FeedKind, products: FeedProduct[], shop: FeedShop): string {
  if (kind === 'google') return googleMerchantXml(products, shop);
  if (kind === 'meta') return metaCsv(products, shop);
  return compariXml(products);
}
