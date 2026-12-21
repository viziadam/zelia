/**
 * Order attribution (SPEC-GROWTH S6.3): which channel brought the visitor. The first touch of a session is read
 * from the landing URL and the referrer, kept in the browser's sessionStorage (no cookie) and sent with the
 * order. The server cleans it again and classifies it, so nothing the browser says is trusted.
 */

export const CHANNELS = ['organic', 'paid', 'email', 'social', 'direct', 'referral'] as const;
export type Channel = (typeof CHANNELS)[number];

export type FirstTouch = {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  /** Host of the external page the visitor came from, when there was one. */
  referrerHost: string | null;
  /** The ad network put a click id on the URL (`gclid`, `fbclid`, `msclkid`, `ttclid`). */
  clickId: 'google' | 'meta' | 'microsoft' | 'tiktok' | null;
};

const MAX_LEN = 100;

/** UTM values are lower-cased, trimmed, and limited to a safe alphabet; anything else is dropped. */
export function cleanUtm(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().slice(0, MAX_LEN);
  return /^[a-z0-9][a-z0-9 _.\-+%/:@|]*$/.test(s) ? s : null;
}

const SEARCH_ENGINES = [
  'google',
  'bing',
  'yahoo',
  'duckduckgo',
  'ecosia',
  'yandex',
  'brave',
  'startpage',
  'qwant',
  'baidu',
  'seznam',
];
const SOCIAL = [
  'facebook',
  'fb',
  'instagram',
  'ig',
  'tiktok',
  'pinterest',
  'youtube',
  'twitter',
  'x',
  'linkedin',
  'reddit',
  'threads',
  'whatsapp',
  'messenger',
  't.co',
  'lnkd.in',
  'l.facebook',
  'lm.facebook',
  'l.instagram',
];
const PAID_MEDIA = new Set([
  'cpc',
  'ppc',
  'paid',
  'paidsearch',
  'paid-search',
  'paid_search',
  'paid-social',
  'paid_social',
  'paidsocial',
  'display',
  'cpm',
  'cpv',
  'retargeting',
  'remarketing',
  'shopping',
  'pmax',
]);
const SOCIAL_MEDIA = new Set(['social', 'social-media', 'social_media', 'sm', 'organic-social']);
const EMAIL_MEDIA = new Set(['email', 'e-mail', 'newsletter', 'mail']);
const EMAIL_SOURCES = new Set(['newsletter', 'brevo', 'sendinblue', 'email', 'mailchimp']);

const hostMatches = (host: string, names: readonly string[]): boolean => {
  const h = host.toLowerCase().replace(/^(www|m|l|lm)\./, '');
  const label = h.split('.')[0]!;
  return names.some((n) => h === n || label === n || h.startsWith(`${n}.`));
};

/** The channel of a visit. UTM tags win over the click id, which wins over the referrer. */
export function classifyChannel(t: Partial<FirstTouch> & { ownHost?: string | null }): Channel {
  const medium = cleanUtm(t.medium) ?? '';
  const source = cleanUtm(t.source) ?? '';
  if (PAID_MEDIA.has(medium)) return 'paid';
  if (EMAIL_MEDIA.has(medium) || (!medium && EMAIL_SOURCES.has(source))) return 'email';
  if (SOCIAL_MEDIA.has(medium)) return 'social';
  if (medium === 'organic') return SOCIAL.includes(source) ? 'social' : 'organic';
  if (t.clickId === 'google' || t.clickId === 'microsoft') return 'paid';
  if (t.clickId === 'tiktok') return 'paid';
  if (t.clickId === 'meta') return medium || source ? 'paid' : 'social';
  const refHost = t.referrerHost?.toLowerCase() || '';
  if (source) {
    if (SEARCH_ENGINES.includes(source)) return 'organic';
    if (SOCIAL.includes(source)) return 'social';
  }
  if (!medium && !source && refHost) {
    if (
      t.ownHost &&
      refHost.replace(/^www\./, '') === t.ownHost.toLowerCase().replace(/^www\./, '')
    )
      return 'direct';
    if (hostMatches(refHost, SEARCH_ENGINES)) return 'organic';
    if (hostMatches(refHost, SOCIAL)) return 'social';
    return 'referral';
  }
  if (medium || source) return 'referral';
  return 'direct';
}

const CLICK_IDS: [string, NonNullable<FirstTouch['clickId']>][] = [
  ['gclid', 'google'],
  ['gbraid', 'google'],
  ['wbraid', 'google'],
  ['fbclid', 'meta'],
  ['msclkid', 'microsoft'],
  ['ttclid', 'tiktok'],
];

/**
 * The first touch of a landing page view, or null when it carries nothing (no tags, no click id, no external
 * referrer): such a visit is "direct" and needs no storage.
 */
export function readFirstTouch(a: {
  search: string;
  referrer: string;
  ownHost: string;
}): FirstTouch | null {
  const q = new URLSearchParams(a.search);
  const source = cleanUtm(q.get('utm_source'));
  const medium = cleanUtm(q.get('utm_medium'));
  const campaign = cleanUtm(q.get('utm_campaign'));
  const clickId = CLICK_IDS.find(([k]) => q.has(k))?.[1] ?? null;
  let referrerHost: string | null = null;
  try {
    const h = new URL(a.referrer).hostname.toLowerCase();
    if (h && h.replace(/^www\./, '') !== a.ownHost.toLowerCase().replace(/^www\./, ''))
      referrerHost = h;
  } catch {
    /* no referrer */
  }
  if (!source && !medium && !campaign && !clickId && !referrerHost) return null;
  return { source, medium, campaign, referrerHost, clickId };
}

/** What a browser sends back with the order; cleaned and re-checked here. Null when nothing usable. */
export function parseStoredTouch(raw: unknown): FirstTouch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const host = (v: unknown) =>
    typeof v === 'string' && /^[a-z0-9.-]{1,100}$/i.test(v) ? v.toLowerCase() : null;
  const clickId =
    (['google', 'meta', 'microsoft', 'tiktok'] as const).find((c) => c === r.clickId) ?? null;
  const t: FirstTouch = {
    source: cleanUtm(r.source),
    medium: cleanUtm(r.medium),
    campaign: cleanUtm(r.campaign),
    referrerHost: host(r.referrerHost),
    clickId,
  };
  return t.source || t.medium || t.campaign || t.referrerHost || t.clickId ? t : null;
}

export type OrderAttribution = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  channel: Channel;
};

/** What is stored on the order. A visit without any first touch is `direct`. */
export function attributionForOrder(raw: unknown, ownHost: string | null): OrderAttribution {
  const t = parseStoredTouch(raw);
  if (!t) return { utmSource: null, utmMedium: null, utmCampaign: null, channel: 'direct' };
  return {
    utmSource: t.source,
    utmMedium: t.medium,
    utmCampaign: t.campaign,
    channel: classifyChannel({ ...t, ownHost }),
  };
}

/** GA4's default channel group names, mapped to ours so both sources use the same words. */
export function channelFromGa4Group(group: string): Channel {
  const g = group.toLowerCase();
  if (g.includes('paid') || g === 'display' || g === 'cross-network' || g === 'affiliates')
    return 'paid';
  if (g === 'organic search' || g === 'organic shopping' || g === 'organic video') return 'organic';
  if (g === 'organic social') return 'social';
  if (g === 'email') return 'email';
  if (g === 'direct') return 'direct';
  if (g === 'referral') return 'referral';
  return 'referral';
}
