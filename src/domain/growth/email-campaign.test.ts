import { describe, expect, it } from 'vitest';
import {
  BREVO_UNSUBSCRIBE,
  canMoveEmail,
  checkSchedule,
  dailyLimitCheck,
  isEditable,
  normalizeSubjects,
  parseBucharestLocal,
  parseDailyLimit,
  parseStats,
  renderCampaignEmail,
  statsRates,
  validateCopy,
  withUtm,
  type EmailCopy,
  type RenderInput,
} from './email-campaign';

const copy = (o: Partial<EmailCopy> = {}): EmailCopy => ({
  subjects: ['Genți noi pentru drum', 'Pregătit de călătorie?', 'Bagajul perfect'],
  subjectIndex: 0,
  preheader: 'Descoperă noua colecție',
  headline: 'Noua colecție de călătorie',
  intro: 'Prima linie.\n\nA doua <linie>.',
  cta: 'Vezi colecția',
  ...o,
});

const colors = {
  bg: '#f',
  surface: '#fff',
  text: '#111',
  muted: '#666',
  border: '#ddd',
  accent: '#a00',
};
const input = (o: Partial<RenderInput> = {}): RenderInput => ({
  locale: 'ro',
  brand: 'Zellia',
  copy: copy(),
  products: [
    {
      sku: 'A1',
      name: 'Geantă "Lina"',
      price: '199,99 lei',
      url: 'https://shop.example/p/lina',
      imageUrl: 'https://shop.example/files/a.jpg',
    },
  ],
  seller: { name: 'Zellia SRL', address: 'Str. Test 1', taxId: 'RO123' },
  shopUrl: 'https://shop.example/ro',
  utmCampaign: 'toamna-2026-11',
  unsubscribeHref: BREVO_UNSUBSCRIBE,
  colors,
  ...o,
});

describe('email copy', () => {
  it('accepts a copy within the limits', () => expect(validateCopy(copy())).toEqual({}));
  it('limits the subject to 60 and the preheader to 100 characters', () => {
    const e = validateCopy(
      copy({
        subjects: ['x'.repeat(61)],
        preheader: 'y'.repeat(101),
        headline: '',
        intro: '',
        cta: '',
      }),
    );
    expect(e).toEqual({
      subject: 'too_long',
      preheader: 'too_long',
      headline: 'required',
      intro: 'required',
      cta: 'required',
    });
  });
  it('counts characters, not UTF-16 units', () => {
    expect(validateCopy(copy({ subjects: ['ă'.repeat(60)] })).subject).toBeUndefined();
  });
  it('needs a chosen subject', () =>
    expect(validateCopy(copy({ subjectIndex: 5 })).subject).toBe('required'));
  it('keeps at most three distinct, trimmed subject variants', () =>
    expect(normalizeSubjects([' A  b ', 'A b', 'C', '', 'D', 'E'])).toEqual(['A b', 'C', 'D']));
});

describe('state machine', () => {
  it('goes draft → scheduled → sent and never back', () => {
    expect(canMoveEmail('draft', 'scheduled')).toBe(true);
    expect(canMoveEmail('scheduled', 'sent')).toBe(true);
    expect(canMoveEmail('draft', 'sent')).toBe(false);
    expect(canMoveEmail('sent', 'draft')).toBe(false);
    expect(canMoveEmail('scheduled', 'draft')).toBe(false);
  });
  it('edits only a draft', () => {
    expect(isEditable('draft')).toBe(true);
    expect(isEditable('scheduled')).toBe(false);
  });
});

describe('rendered mail', () => {
  const m = renderCampaignEmail(input());
  it('uses the chosen subject and escapes the text', () => {
    expect(m.subject).toBe('Genți noi pentru drum');
    expect(m.html).toContain('A doua &lt;linie&gt;.');
    expect(m.html).not.toContain('<linie>');
    expect(m.html).toContain('Geantă &quot;Lina&quot;');
  });
  it('shows the real price and image of the product', () => {
    expect(m.html).toContain('199,99 lei');
    expect(m.html).toContain('https://shop.example/files/a.jpg');
  });
  it('tags every shop link with the campaign UTM', () => {
    const links = [...m.html.matchAll(/href="([^"]+)"/g)].map((x) => x[1]!.replace(/&amp;/g, '&'));
    const shop = links.filter((l) => l.startsWith('https://shop.example'));
    expect(shop.length).toBe(2);
    for (const l of shop) {
      const u = new URL(l);
      expect(u.searchParams.get('utm_source')).toBe('brevo');
      expect(u.searchParams.get('utm_medium')).toBe('email');
      expect(u.searchParams.get('utm_campaign')).toBe('toamna-2026-11');
    }
  });
  it('carries the unsubscribe link and the seller identification in every mail', () => {
    expect(m.html).toContain(`href="${BREVO_UNSUBSCRIBE}"`);
    expect(m.html).toContain('Dezabonare');
    expect(m.html).toContain('Zellia SRL · Str. Test 1 · RO123');
    expect(m.text).toContain('Dezabonare: {{ unsubscribe }}');
  });
  it('speaks the language of the recipient in the footer', () => {
    expect(renderCampaignEmail(input({ locale: 'hu' })).html).toContain('Leiratkozás');
    expect(renderCampaignEmail(input({ locale: 'en' })).html).toContain('Unsubscribe');
  });
  it('works without products', () => {
    const r = renderCampaignEmail(input({ products: [] }));
    expect(r.html).not.toContain('<img');
    expect(r.html).toContain('Vezi colecția');
  });
  it('adds UTM to an address that already has a query', () => {
    expect(withUtm('https://a.test/p?x=1', 'c')).toBe(
      'https://a.test/p?x=1&utm_source=brevo&utm_medium=email&utm_campaign=c',
    );
  });
});

describe('daily send limit', () => {
  it('fits a campaign into what is left of the day', () => {
    expect(dailyLimitCheck({ limit: 300, alreadyScheduled: 100, recipients: 200 })).toEqual({
      ok: true,
      remaining: 200,
      over: 0,
    });
  });
  it('reports how many do not fit', () => {
    expect(dailyLimitCheck({ limit: 300, alreadyScheduled: 250, recipients: 120 })).toEqual({
      ok: false,
      remaining: 50,
      over: 70,
    });
  });
  it('does not send to nobody', () =>
    expect(dailyLimitCheck({ limit: 300, alreadyScheduled: 0, recipients: 0 }).ok).toBe(false));
  it('parses the owner number', () => {
    expect(parseDailyLimit(' 500 ')).toBe(500);
    expect(parseDailyLimit('0')).toBeNull();
    expect(parseDailyLimit('1e3')).toBeNull();
    expect(parseDailyLimit('')).toBeNull();
  });
});

describe('schedule', () => {
  const now = new Date('2026-12-01T10:00:00Z');
  it('needs ten minutes of lead and at most 90 days', () => {
    expect(checkSchedule(new Date('2026-12-01T10:05:00Z'), now)).toBe('too_soon');
    expect(checkSchedule(new Date('2026-12-01T10:10:00Z'), now)).toBe('ok');
    expect(checkSchedule(new Date('2027-03-15T10:00:00Z'), now)).toBe('too_far');
    expect(checkSchedule(new Date('x'), now)).toBe('invalid');
  });
});

describe('statistics', () => {
  it('reads unknown input as zeros', () => {
    expect(parseStats(null).sent).toBe(0);
    expect(parseStats({ sent: -3, delivered: 'x', uniqueViews: 4.9 })).toMatchObject({
      sent: 0,
      delivered: 0,
      uniqueViews: 4,
    });
  });
  it('rates against the delivered mails, with one decimal', () => {
    const s = parseStats({
      sent: 100,
      delivered: 90,
      uniqueViews: 30,
      uniqueClicks: 9,
      unsubscriptions: 1,
      hardBounces: 5,
      softBounces: 5,
    });
    expect(statsRates(s)).toEqual({ open: 33.3, click: 10, unsubscribe: 1.1, bounce: 10 });
  });
  it('has no rate before anything was delivered', () =>
    expect(statsRates(parseStats({})).open).toBeNull());
});

describe('time typed in the form', () => {
  it('reads Bucharest winter and summer time', () => {
    expect(parseBucharestLocal('2026-12-12T10:00')?.toISOString()).toBe('2026-12-12T08:00:00.000Z');
    expect(parseBucharestLocal('2026-07-01T10:00')?.toISOString()).toBe('2026-07-01T07:00:00.000Z');
  });
  it('refuses nonsense and times that do not exist', () => {
    expect(parseBucharestLocal('')).toBeNull();
    expect(parseBucharestLocal('2026-13-01T10:00')).toBeNull();
    expect(parseBucharestLocal('2026-03-29T03:30')).toBeNull(); // skipped by the clock change
  });
});
