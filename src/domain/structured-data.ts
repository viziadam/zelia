/**
 * schema.org JSON-LD builders (S5.2): breadcrumbs, listings, organization, offer extras (shipping and
 * returns for Google's merchant listings), articles, and a required-field checker the tests share.
 * Pure functions: the pages feed them settings and catalog data.
 */
import { baniToDecimalString } from './vat';

type Json = Record<string, unknown>;
const SCHEMA = 'https://schema.org/';

const absolute = (base: string, url: string) =>
  /^https?:\/\//i.test(url)
    ? url
    : `${base.replace(/\/+$/, '')}${url.startsWith('/') ? '' : '/'}${url}`;

export function breadcrumbList(items: { name: string; url: string }[]) {
  return {
    '@type': 'BreadcrumbList' as const,
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem' as const,
      position: i + 1,
      name: it.name,
      item: it.url,
    })),
  };
}

/** `offset` is the number of items on earlier pages, so positions keep counting across pages. */
export function itemList(items: { name: string; url: string }[], offset = 0) {
  return {
    '@type': 'ItemList' as const,
    numberOfItems: items.length,
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem' as const,
      position: offset + i + 1,
      url: it.url,
      name: it.name,
    })),
  };
}

export function organizationNode(o: {
  name: string;
  url: string;
  logoUrl?: string;
  sameAs?: string[];
  email?: string;
  phone?: string;
}) {
  return {
    '@type': 'Organization' as const,
    name: o.name,
    url: o.url,
    ...(o.logoUrl
      ? { logo: { '@type': 'ImageObject' as const, url: absolute(o.url, o.logoUrl) } }
      : {}),
    ...(o.sameAs?.length ? { sameAs: o.sameAs } : {}),
    ...(o.email ? { email: o.email } : {}),
    ...(o.phone ? { telephone: o.phone } : {}),
  };
}

export type ShippingSummary = {
  priceBani: number;
  freeOverBani: number | null;
  minDays: number;
  maxDays: number;
  handlingDays: number;
};

const days = (min: number, max: number) => ({
  '@type': 'QuantitativeValue' as const,
  minValue: min,
  maxValue: max,
  unitCode: 'DAY' as const,
});

/** `OfferShippingDetails` for delivery inside Romania; free once the product price reaches the threshold. */
export function shippingDetails(m: ShippingSummary, priceBani: number) {
  const free = m.freeOverBani !== null && priceBani >= m.freeOverBani;
  return {
    '@type': 'OfferShippingDetails' as const,
    shippingRate: {
      '@type': 'MonetaryAmount' as const,
      value: baniToDecimalString(free ? 0 : m.priceBani),
      currency: 'RON',
    },
    shippingDestination: { '@type': 'DefinedRegion' as const, addressCountry: 'RO' },
    deliveryTime: {
      '@type': 'ShippingDeliveryTime' as const,
      handlingTime: days(0, m.handlingDays),
      transitTime: days(m.minDays, m.maxDays),
    },
  };
}

export const RETURN_DAYS = 14;

export function merchantReturnPolicy(costBearer: 'CUSTOMER' | 'SELLER') {
  return {
    '@type': 'MerchantReturnPolicy' as const,
    applicableCountry: 'RO',
    returnPolicyCategory: `${SCHEMA}MerchantReturnFiniteReturnWindow`,
    merchantReturnDays: RETURN_DAYS,
    returnMethod: `${SCHEMA}ReturnByMail`,
    returnFees: costBearer === 'SELLER' ? `${SCHEMA}FreeReturn` : `${SCHEMA}ReturnShippingFees`,
  };
}

export function articleNode(a: {
  headline: string;
  url: string;
  description?: string;
  image?: string;
  author: string;
  publishedAt: Date;
  modifiedAt?: Date;
  publisher: { name: string; url: string };
  locale: string;
}) {
  return {
    '@type': 'Article' as const,
    headline: a.headline,
    ...(a.description ? { description: a.description } : {}),
    ...(a.image ? { image: [a.image] } : {}),
    author: { '@type': 'Person' as const, name: a.author },
    publisher: { '@type': 'Organization' as const, name: a.publisher.name, url: a.publisher.url },
    datePublished: a.publishedAt.toISOString(),
    dateModified: (a.modifiedAt ?? a.publishedAt).toISOString(),
    mainEntityOfPage: { '@type': 'WebPage' as const, '@id': a.url },
    url: a.url,
    inLanguage: a.locale,
  };
}

// ───────────── Required fields (shared by unit and e2e tests) ─────────────

const REQUIRED: Record<string, string[]> = {
  Product: ['name', 'image', 'offers'],
  Offer: ['price', 'priceCurrency', 'availability', 'url'],
  Organization: ['name', 'url'],
  WebSite: ['name', 'url'],
  BreadcrumbList: ['itemListElement'],
  ItemList: ['itemListElement'],
  Article: ['headline', 'datePublished', 'author'],
};

const empty = (v: unknown) =>
  v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** Names of required fields a node lacks; a nested `offers` object is checked too (`offers.url`). */
export function missingRequired(node: Json): string[] {
  const type = String(node['@type'] ?? '');
  const missing = (REQUIRED[type] ?? []).filter((f) => empty(node[f]));
  const offers = node.offers;
  if (type === 'Product' && offers && typeof offers === 'object' && !Array.isArray(offers)) {
    for (const f of missingRequired(offers as Json)) missing.push(`offers.${f}`);
  }
  return missing;
}

/** The nodes of a parsed JSON-LD document (`@graph` is flattened). */
export function jsonLdNodes(doc: unknown): Json[] {
  if (!doc || typeof doc !== 'object') return [];
  const d = doc as Json;
  return Array.isArray(d['@graph']) ? (d['@graph'] as Json[]) : [d];
}

// ───────────── Admin: logo and social profiles ─────────────

export type PresenceData = { logoUrl: string; sameAs: string[] };
export const MAX_SAME_AS = 10;

export function parsePresenceForm(i: {
  logoUrl: string;
  socialLinks: string;
}): { ok: true; data: PresenceData } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const logoUrl = i.logoUrl.trim();
  if (logoUrl) {
    const site = logoUrl.startsWith('/') && !logoUrl.startsWith('//') && !/\s/.test(logoUrl);
    let https = false;
    try {
      https = new URL(logoUrl).protocol === 'https:';
    } catch {
      https = false;
    }
    if (!site && !https) errors.logoUrl = 'invalid';
    else if (logoUrl.length > 300) errors.logoUrl = 'too_long';
  }
  const sameAs = i.socialLinks
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (sameAs.length > MAX_SAME_AS) errors.socialLinks = 'too_many';
  else if (
    sameAs.some((l) => {
      try {
        return new URL(l).protocol !== 'https:' || l.length > 300;
      } catch {
        return true;
      }
    })
  ) {
    errors.socialLinks = 'invalid';
  }
  return Object.keys(errors).length
    ? { ok: false, errors }
    : { ok: true, data: { logoUrl, sameAs } };
}
