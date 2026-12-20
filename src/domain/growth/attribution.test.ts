import { describe, expect, it } from 'vitest';
import {
  attributionForOrder,
  channelFromGa4Group,
  classifyChannel,
  cleanUtm,
  parseStoredTouch,
  readFirstTouch,
} from './attribution';

describe('classifyChannel', () => {
  it('paid media beats everything', () => {
    expect(classifyChannel({ source: 'google', medium: 'cpc' })).toBe('paid');
    expect(classifyChannel({ source: 'facebook', medium: 'paid-social' })).toBe('paid');
    expect(
      classifyChannel({ source: 'facebook', medium: 'CPC', referrerHost: 'l.facebook.com' }),
    ).toBe('paid');
  });
  it('email', () => {
    expect(classifyChannel({ medium: 'email' })).toBe('email');
    expect(classifyChannel({ source: 'newsletter', medium: 'newsletter' })).toBe('email');
    expect(classifyChannel({ source: 'brevo' })).toBe('email');
  });
  it('social by medium, source or referrer', () => {
    expect(classifyChannel({ source: 'ig', medium: 'social' })).toBe('social');
    expect(classifyChannel({ source: 'instagram' })).toBe('social');
    expect(classifyChannel({ referrerHost: 'l.instagram.com' })).toBe('social');
    expect(classifyChannel({ referrerHost: 'www.facebook.com' })).toBe('social');
    expect(classifyChannel({ source: 'facebook', medium: 'organic' })).toBe('social');
  });
  it('organic search by referrer, source or medium', () => {
    expect(classifyChannel({ referrerHost: 'www.google.com' })).toBe('organic');
    expect(classifyChannel({ referrerHost: 'www.bing.com' })).toBe('organic');
    expect(classifyChannel({ referrerHost: 'duckduckgo.com' })).toBe('organic');
    expect(classifyChannel({ source: 'google', medium: 'organic' })).toBe('organic');
    expect(classifyChannel({ source: 'bing' })).toBe('organic');
  });
  it('click ids mean paid, except a bare fbclid which is social', () => {
    expect(classifyChannel({ clickId: 'google' })).toBe('paid');
    expect(classifyChannel({ clickId: 'microsoft' })).toBe('paid');
    expect(classifyChannel({ clickId: 'meta' })).toBe('social');
    expect(classifyChannel({ clickId: 'meta', source: 'facebook', medium: 'ads' })).toBe('paid');
  });
  it('other referrers are referral; no info or our own host is direct', () => {
    expect(classifyChannel({ referrerHost: 'blog.example.org' })).toBe('referral');
    expect(classifyChannel({})).toBe('direct');
    expect(classifyChannel({ referrerHost: 'www.zellia.ro', ownHost: 'zellia.ro' })).toBe('direct');
    expect(classifyChannel({ source: 'partner-site' })).toBe('referral');
  });
});

describe('cleanUtm', () => {
  it('lower-cases, trims and drops unsafe values', () => {
    expect(cleanUtm('  Winter_Sale-2026 ')).toBe('winter_sale-2026');
    expect(cleanUtm('<script>')).toBeNull();
    expect(cleanUtm('')).toBeNull();
    expect(cleanUtm(5)).toBeNull();
    expect(cleanUtm('a'.repeat(300))).toHaveLength(100);
  });
});

describe('readFirstTouch', () => {
  const own = 'zellia.ro';
  it('reads tags and click ids', () => {
    expect(
      readFirstTouch({
        search: '?utm_source=Newsletter&utm_medium=email&utm_campaign=winter&gclid=abc',
        referrer: '',
        ownHost: own,
      }),
    ).toEqual({
      source: 'newsletter',
      medium: 'email',
      campaign: 'winter',
      referrerHost: null,
      clickId: 'google',
    });
  });
  it('keeps an external referrer, ignores our own and returns null for a direct visit', () => {
    expect(
      readFirstTouch({ search: '', referrer: 'https://www.google.com/', ownHost: own })
        ?.referrerHost,
    ).toBe('www.google.com');
    expect(
      readFirstTouch({ search: '', referrer: 'https://www.zellia.ro/x', ownHost: own }),
    ).toBeNull();
    expect(readFirstTouch({ search: '', referrer: '', ownHost: own })).toBeNull();
    expect(readFirstTouch({ search: '?page=2', referrer: 'garbage', ownHost: own })).toBeNull();
  });
});

describe('parseStoredTouch / attributionForOrder', () => {
  it('re-validates what the browser sent', () => {
    expect(
      parseStoredTouch({ source: '<b>', medium: 'email', referrerHost: 'a b', clickId: 'evil' }),
    ).toEqual({
      source: null,
      medium: 'email',
      campaign: null,
      referrerHost: null,
      clickId: null,
    });
    expect(parseStoredTouch(null)).toBeNull();
    expect(parseStoredTouch({ source: '<b>' })).toBeNull();
  });
  it('stores the tags and the channel on the order; no touch is direct', () => {
    expect(
      attributionForOrder(
        { source: 'Newsletter', medium: 'email', campaign: 'Winter' },
        'zellia.ro',
      ),
    ).toEqual({
      utmSource: 'newsletter',
      utmMedium: 'email',
      utmCampaign: 'winter',
      channel: 'email',
    });
    expect(attributionForOrder(undefined, 'zellia.ro')).toEqual({
      utmSource: null,
      utmMedium: null,
      utmCampaign: null,
      channel: 'direct',
    });
    expect(attributionForOrder({ referrerHost: 'www.google.ro' }, 'zellia.ro').channel).toBe(
      'organic',
    );
  });
});

describe('channelFromGa4Group', () => {
  it('maps the default channel groups', () => {
    expect(channelFromGa4Group('Organic Search')).toBe('organic');
    expect(channelFromGa4Group('Paid Search')).toBe('paid');
    expect(channelFromGa4Group('Paid Social')).toBe('paid');
    expect(channelFromGa4Group('Organic Social')).toBe('social');
    expect(channelFromGa4Group('Email')).toBe('email');
    expect(channelFromGa4Group('Direct')).toBe('direct');
    expect(channelFromGa4Group('Referral')).toBe('referral');
    expect(channelFromGa4Group('Unassigned')).toBe('referral');
  });
});
