import { describe, expect, it } from 'vitest';
import {
  articleNode,
  breadcrumbList,
  itemList,
  merchantReturnPolicy,
  missingRequired,
  organizationNode,
  parsePresenceForm,
  shippingDetails,
} from './structured-data';

describe('breadcrumbList', () => {
  it('numbers the items from 1', () => {
    const n = breadcrumbList([
      { name: 'Acasă', url: 'https://x.ro' },
      { name: 'Genți', url: 'https://x.ro/genti' },
    ]);
    expect(n['@type']).toBe('BreadcrumbList');
    expect(n.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Acasă', item: 'https://x.ro' },
      { '@type': 'ListItem', position: 2, name: 'Genți', item: 'https://x.ro/genti' },
    ]);
  });
});

describe('itemList', () => {
  it('lists the items of a page with a running position (offset for later pages)', () => {
    const n = itemList(
      [
        { name: 'A', url: 'https://x.ro/p/a' },
        { name: 'B', url: 'https://x.ro/p/b' },
      ],
      24,
    );
    expect(n.numberOfItems).toBe(2);
    expect(n.itemListElement.map((i) => i.position)).toEqual([25, 26]);
    expect(n.itemListElement[0]).toMatchObject({
      '@type': 'ListItem',
      url: 'https://x.ro/p/a',
      name: 'A',
    });
  });
});

describe('organizationNode', () => {
  it('carries logo and sameAs only when set', () => {
    const bare = organizationNode({ name: 'Z', url: 'https://x.ro' });
    expect(bare).not.toHaveProperty('logo');
    expect(bare).not.toHaveProperty('sameAs');
    const full = organizationNode({
      name: 'Z',
      url: 'https://x.ro',
      logoUrl: '/logo.png',
      sameAs: ['https://facebook.com/z'],
      email: 'a@x.ro',
      phone: '+40 700 000 000',
    });
    expect(full.logo).toEqual({ '@type': 'ImageObject', url: 'https://x.ro/logo.png' });
    expect(full.sameAs).toEqual(['https://facebook.com/z']);
    expect(full.email).toBe('a@x.ro');
  });
});

describe('shippingDetails', () => {
  const method = { priceBani: 1999, freeOverBani: 30000, minDays: 2, maxDays: 4, handlingDays: 1 };
  it('prices the shipping in RON as a decimal string and adds the delivery window', () => {
    const n = shippingDetails(method, 15000);
    expect(n['@type']).toBe('OfferShippingDetails');
    expect(n.shippingRate).toEqual({ '@type': 'MonetaryAmount', value: '19.99', currency: 'RON' });
    expect(n.shippingDestination).toEqual({ '@type': 'DefinedRegion', addressCountry: 'RO' });
    expect(n.deliveryTime.handlingTime).toMatchObject({
      minValue: 0,
      maxValue: 1,
      unitCode: 'DAY',
    });
    expect(n.deliveryTime.transitTime).toMatchObject({ minValue: 2, maxValue: 4, unitCode: 'DAY' });
  });
  it('is free from the free-shipping threshold', () => {
    expect(shippingDetails(method, 30000).shippingRate.value).toBe('0.00');
    expect(shippingDetails({ ...method, freeOverBani: null }, 99999999).shippingRate.value).toBe(
      '19.99',
    );
  });
});

describe('merchantReturnPolicy', () => {
  it('describes the 14-day return by mail and who pays', () => {
    const buyer = merchantReturnPolicy('CUSTOMER');
    expect(buyer).toMatchObject({
      '@type': 'MerchantReturnPolicy',
      applicableCountry: 'RO',
      returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
      merchantReturnDays: 14,
      returnMethod: 'https://schema.org/ReturnByMail',
      returnFees: 'https://schema.org/ReturnShippingFees',
    });
    expect(merchantReturnPolicy('SELLER').returnFees).toBe('https://schema.org/FreeReturn');
  });
});

describe('articleNode', () => {
  it('builds an Article with dates and publisher', () => {
    const n = articleNode({
      headline: 'Ghid',
      url: 'https://x.ro/ghiduri/a',
      description: 'd',
      image: 'https://x.ro/i.jpg',
      author: 'Echipa',
      publishedAt: new Date('2026-12-01T10:00:00Z'),
      modifiedAt: new Date('2026-12-05T10:00:00Z'),
      publisher: { name: 'Z', url: 'https://x.ro' },
      locale: 'ro',
    });
    expect(n['@type']).toBe('Article');
    expect(n.datePublished).toBe('2026-12-01T10:00:00.000Z');
    expect(n.dateModified).toBe('2026-12-05T10:00:00.000Z');
    expect(n.mainEntityOfPage).toEqual({ '@type': 'WebPage', '@id': 'https://x.ro/ghiduri/a' });
    expect(n.inLanguage).toBe('ro');
    expect(missingRequired(n)).toEqual([]);
  });
});

describe('missingRequired', () => {
  it('reports the required fields a node lacks', () => {
    expect(missingRequired({ '@type': 'Product', name: 'x' })).toEqual(
      expect.arrayContaining(['offers']),
    );
    expect(missingRequired({ '@type': 'Organization', name: 'x', url: 'https://x.ro' })).toEqual(
      [],
    );
    expect(missingRequired({ '@type': 'BreadcrumbList', itemListElement: [] })).toEqual([
      'itemListElement',
    ]);
    expect(missingRequired({ '@type': 'Unknown' })).toEqual([]);
  });

  it('checks the nested offer of a product', () => {
    const product = {
      '@type': 'Product',
      name: 'x',
      image: ['i'],
      offers: { '@type': 'Offer', price: '1.00', priceCurrency: 'RON' },
    };
    expect(missingRequired(product)).toEqual(['offers.availability', 'offers.url']);
  });
});

describe('parsePresenceForm', () => {
  it('accepts an https logo or a site path and a list of profile links', () => {
    const r = parsePresenceForm({
      logoUrl: ' /uploads/logo.png ',
      socialLinks: 'https://facebook.com/z\n\nhttps://instagram.com/z \n',
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.logoUrl).toBe('/uploads/logo.png');
      expect(r.data.sameAs).toEqual(['https://facebook.com/z', 'https://instagram.com/z']);
    }
  });
  it('rejects non-https profile links, bad logos and too many links', () => {
    const r = parsePresenceForm({
      logoUrl: 'javascript:alert(1)',
      socialLinks: 'http://insecure.example\nnot a url',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors.logoUrl).toBe('invalid');
      expect(r.errors.socialLinks).toBe('invalid');
    }
    const many = Array.from({ length: 11 }, (_, i) => `https://x.com/${i}`).join('\n');
    const m = parsePresenceForm({ logoUrl: '', socialLinks: many });
    expect(m.ok).toBe(false);
    if (!m.ok) expect(m.errors.socialLinks).toBe('too_many');
  });
  it('treats blanks as "not set"', () => {
    const r = parsePresenceForm({ logoUrl: '', socialLinks: '' });
    expect(r).toEqual({ ok: true, data: { logoUrl: '', sameAs: [] } });
  });
});
