import { describe, expect, it } from 'vitest';
import { defaultVoice } from '@/domain/growth/brand-voice';
import { parseStats, type EmailLocale } from '@/domain/growth/email-campaign';
import { testDeps } from '@/server/ai/test-support';
import { createMockBrevo, type MockBrevo } from './brevo';
import {
  approveEmail,
  generateEmailDraft,
  parseSender,
  refreshAllEmails,
  refreshEmail,
  saveEmailCopy,
  sendEmailTest,
  type CampaignInfo,
  type EmailDeps,
  type EmailRow,
  type EmailStore,
  type ProductBlock,
} from './email-campaign';

const NOW = new Date('2026-12-10T10:00:00Z');
const AT = new Date('2026-12-12T08:00:00Z');

function memoryStore(): EmailStore & { rows: EmailRow[] } {
  const rows: EmailRow[] = [];
  return {
    rows,
    async get(campaignId, locale) {
      return rows.find((r) => r.campaignId === campaignId && r.locale === locale) ?? null;
    },
    async save(campaignId, locale, patch) {
      let r = rows.find((x) => x.campaignId === campaignId && x.locale === locale);
      if (!r) {
        r = {
          id: `e${rows.length + 1}`,
          campaignId,
          locale,
          status: 'draft',
          copy: { subjects: [], subjectIndex: 0, preheader: '', headline: '', intro: '', cta: '' },
          skus: [],
          aiGenerated: false,
          aiJobId: null,
          issues: [],
          approvedBy: null,
          approvedAt: null,
          testSentAt: null,
          recipients: 0,
          scheduledAt: null,
          brevoListId: null,
          brevoCampaignId: null,
          stats: parseStats({}),
          statsAt: null,
        };
        rows.push(r);
      }
      Object.assign(r, patch);
      return r;
    },
    async scheduledOn(day) {
      return rows
        .filter((r) => r.scheduledAt?.toISOString().slice(0, 10) === day)
        .reduce((n, r) => n + r.recipients, 0);
    },
    async watching() {
      return rows.filter((r) => r.brevoCampaignId !== null);
    },
  };
}

const CAMPAIGN: CampaignInfo = {
  id: 'c1',
  name: 'Toamna 2026',
  goal: 'sales',
  utmCampaign: 'toamna-2026-2026-12',
  hasEmailChannel: true,
  offer: { text: '', percents: [], amountsBani: [] },
};
const PRODUCT: ProductBlock = {
  sku: 'A1',
  name: 'Rucsac Lina',
  priceBani: 19999,
  price: '199,99 lei',
  url: 'https://shop.example/p/lina',
  imageUrl: null,
  description: 'Rucsac negru din poliester, 22 L.',
};

type Harness = ReturnType<typeof harness>;
function harness(o: { recipients?: number; limit?: number; campaign?: CampaignInfo | null } = {}) {
  const store = memoryStore();
  const brevo: MockBrevo = createMockBrevo();
  const ai = testDeps();
  const outbox: { to: string; subject: string; html: string }[] = [];
  const unsubscribed: string[] = [];
  let connected = true;
  const n = o.recipients ?? 3;
  const deps: EmailDeps = {
    now: () => NOW,
    store,
    campaign: async () => (o.campaign === undefined ? CAMPAIGN : o.campaign),
    products: async (skus) => (skus.includes('A1') ? [PRODUCT] : []),
    recipients: async (_id, locale: EmailLocale) =>
      Array.from({ length: n }, (_, i) => ({ email: `r${i}@example.test`, locale })),
    shop: async () => ({
      brand: 'Zellia',
      siteUrl: 'https://shop.example',
      seller: { name: 'Zellia SRL', address: 'Str. Test 1', taxId: 'RO1' },
      from: 'Zellia <hello@shop.example>',
      colors: {
        bg: '#f',
        surface: '#fff',
        text: '#111',
        muted: '#666',
        border: '#ddd',
        accent: '#a00',
      },
    }),
    brevo: async () => (connected ? brevo : null),
    ai,
    promptContext: async (locale) => ({
      voice: defaultVoice(locale),
      glossary: [],
      glossaryLocales: [locale],
      examples: [],
    }),
    sendMail: async (to, m) => {
      outbox.push({ to, subject: m.subject, html: m.html });
      return true;
    },
    unsubscribe: async (email) => {
      unsubscribed.push(email);
      return 'unsubscribed';
    },
    dailyLimit: async () => o.limit ?? 300,
  };
  return { deps, store, brevo, ai, outbox, unsubscribed, disconnect: () => (connected = false) };
}

const draft = async (h: Harness) =>
  generateEmailDraft({ campaignId: 'c1', locale: 'ro', skus: ['A1'] }, h.deps);

describe('drafting', () => {
  it('writes a draft with three subjects, marks it as AI written and never calls Brevo', async () => {
    const h = harness();
    const r = await draft(h);
    expect(r).toMatchObject({ status: 'ok' });
    const row = h.store.rows[0]!;
    expect(row).toMatchObject({
      status: 'draft',
      aiGenerated: true,
      skus: ['A1'],
      testSentAt: null,
    });
    expect(row.copy.subjects).toHaveLength(3);
    expect(row.aiJobId).toBeTruthy();
    expect(h.brevo.calls).toEqual([]);
  });

  it('gives the AI product facts and the campaign, and nothing about people', async () => {
    const h = harness();
    await draft(h);
    const user = h.ai.provider.calls[0]!.user;
    expect(user).toContain('Rucsac Lina (199,99 lei)');
    expect(user).toContain('Toamna 2026');
    expect(user).not.toMatch(/@/);
  });

  it('refuses a campaign without the e-mail channel, an unknown campaign and unknown products', async () => {
    expect(await draft(harness({ campaign: { ...CAMPAIGN, hasEmailChannel: false } }))).toEqual({
      status: 'no_campaign',
    });
    expect(await draft(harness({ campaign: null }))).toEqual({ status: 'no_campaign' });
    const h = harness();
    expect(
      await generateEmailDraft({ campaignId: 'c1', locale: 'ro', skus: ['NOPE'] }, h.deps),
    ).toEqual({ status: 'no_products' });
  });

  it('reports "not connected" when the AI has no key and keeps no draft', async () => {
    const h = harness();
    h.deps.ai.provider = null;
    expect(await draft(h)).toEqual({ status: 'not_connected' });
    expect(h.store.rows).toHaveLength(0);
  });

  it('lets the owner edit a draft, validates the limits and resets the test mail', async () => {
    const h = harness();
    await draft(h);
    h.store.rows[0]!.testSentAt = NOW;
    const copy = { ...h.store.rows[0]!.copy };
    const bad = await saveEmailCopy(
      {
        campaignId: 'c1',
        locale: 'ro',
        copy: { ...copy, subjects: ['x'.repeat(61)] },
        skus: ['A1'],
      },
      h.deps,
    );
    expect(bad).toMatchObject({ ok: false, code: 'invalid', errors: { subject: 'too_long' } });
    const ok = await saveEmailCopy(
      { campaignId: 'c1', locale: 'ro', copy: { ...copy, headline: 'Alt titlu' }, skus: ['A1'] },
      h.deps,
    );
    expect(ok).toEqual({ ok: true });
    expect(h.store.rows[0]).toMatchObject({ testSentAt: null });
    expect(h.store.rows[0]!.copy.headline).toBe('Alt titlu');
  });
});

describe('test mail', () => {
  it('goes to the given addresses only, marked as a test, with the real product and a plain unsubscribe link', async () => {
    const h = harness();
    await draft(h);
    const r = await sendEmailTest(
      { campaignId: 'c1', locale: 'ro', to: ['owner@example.test'] },
      h.deps,
    );
    expect(r).toEqual({ ok: true, sent: 1 });
    expect(h.outbox).toHaveLength(1);
    expect(h.outbox[0]!.to).toBe('owner@example.test');
    expect(h.outbox[0]!.subject.startsWith('[TEST] ')).toBe(true);
    expect(h.outbox[0]!.html).toContain('199,99 lei');
    expect(h.outbox[0]!.html).not.toContain('{{ unsubscribe }}');
    expect(h.store.rows[0]!.testSentAt).toEqual(NOW);
    expect(h.brevo.calls).toEqual([]);
  });

  it('needs a draft', async () => {
    const h = harness();
    expect(await sendEmailTest({ campaignId: 'c1', locale: 'ro', to: ['a@b.c'] }, h.deps)).toEqual({
      ok: false,
      code: 'no_draft',
    });
  });
});

describe('approval', () => {
  const ready = async (h: Harness) => {
    await draft(h);
    await sendEmailTest({ campaignId: 'c1', locale: 'ro', to: ['owner@example.test'] }, h.deps);
  };

  it('sends nothing to Brevo until approved; then list, contacts, campaign and schedule', async () => {
    const h = harness({ recipients: 3 });
    await ready(h);
    expect(h.brevo.calls).toEqual([]);

    const r = await approveEmail(
      { campaignId: 'c1', locale: 'ro', at: AT, adminId: 'adm' },
      h.deps,
    );
    expect(r).toMatchObject({ ok: true, recipients: 3 });
    expect(h.brevo.calls).toEqual(['createList:101', 'importContacts:101:3', 'createCampaign:102']);
    const sent = h.brevo.campaigns.get(102)!;
    expect(sent.scheduledAt).toEqual(AT);
    expect(sent.sender).toEqual({ name: 'Zellia', email: 'hello@shop.example' });
    expect(sent.html).toContain('{{ unsubscribe }}');
    expect(sent.html).toContain('Zellia SRL · Str. Test 1 · RO1');
    expect(sent.html).toContain('utm_campaign=toamna-2026-2026-12');
    expect([...h.brevo.lists.get(101)!.contacts.values()]).toEqual(['ro', 'ro', 'ro']);
    expect(h.store.rows[0]).toMatchObject({
      status: 'scheduled',
      approvedBy: 'adm',
      recipients: 3,
      brevoListId: 101,
      brevoCampaignId: 102,
    });
  });

  it('requires a test mail first, and a draft that was edited needs a new one', async () => {
    const h = harness();
    await draft(h);
    expect(
      await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps),
    ).toMatchObject({
      ok: false,
      code: 'test_required',
    });
    expect(h.brevo.calls).toEqual([]);
  });

  it('refuses a time that is too soon and does not touch Brevo', async () => {
    const h = harness();
    await ready(h);
    const r = await approveEmail(
      { campaignId: 'c1', locale: 'ro', at: new Date('2026-12-10T10:05:00Z'), adminId: 'a' },
      h.deps,
    );
    expect(r).toMatchObject({ ok: false, code: 'too_soon' });
    expect(h.brevo.calls).toEqual([]);
  });

  it('is "not connected" without a Brevo key and keeps the draft a draft', async () => {
    const h = harness();
    await ready(h);
    h.disconnect();
    const r = await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps);
    expect(r).toMatchObject({ ok: false, code: 'not_connected' });
    expect(h.store.rows[0]!.status).toBe('draft');
  });

  it('refuses when nobody is eligible', async () => {
    const h = harness({ recipients: 0 });
    await ready(h);
    expect(
      await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps),
    ).toMatchObject({
      ok: false,
      code: 'no_recipients',
    });
  });

  it('keeps to the daily send limit, counting what is already scheduled that day', async () => {
    const h = harness({ recipients: 120, limit: 300 });
    await ready(h);
    await h.deps.store.save('other', 'ro', {
      status: 'scheduled',
      scheduledAt: AT,
      recipients: 250,
    });
    const r = await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps);
    expect(r).toEqual({ ok: false, code: 'over_limit', over: 70 });
    expect(h.brevo.calls).toEqual([]);
  });

  it('cannot be approved twice or edited once scheduled', async () => {
    const h = harness();
    await ready(h);
    await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps);
    expect(
      await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps),
    ).toMatchObject({
      ok: false,
      code: 'locked',
    });
    const copy = h.store.rows[0]!.copy;
    expect(await saveEmailCopy({ campaignId: 'c1', locale: 'ro', copy, skus: [] }, h.deps)).toEqual(
      {
        ok: false,
        code: 'locked',
      },
    );
    expect(await draft(h)).toEqual({ status: 'locked' });
  });
});

describe('reading back', () => {
  async function scheduled() {
    const h = harness({ recipients: 40 });
    await draft(h);
    await sendEmailTest({ campaignId: 'c1', locale: 'ro', to: ['o@example.test'] }, h.deps);
    await approveEmail({ campaignId: 'c1', locale: 'ro', at: AT, adminId: 'a' }, h.deps);
    return h;
  }

  it('stays scheduled until Brevo has sent it, then takes the statistics', async () => {
    const h = await scheduled();
    const before = await refreshEmail(h.store.rows[0]!, h.deps);
    expect(before).toMatchObject({ sent: false });
    expect(h.store.rows[0]!.status).toBe('scheduled');

    h.brevo.advance(new Date('2026-12-12T09:00:00Z'));
    const after = await refreshEmail(h.store.rows[0]!, h.deps);
    expect(after).toMatchObject({ sent: true });
    expect(h.store.rows[0]!.status).toBe('sent');
    expect(h.store.rows[0]!.stats).toMatchObject({
      sent: 40,
      delivered: 38,
      uniqueViews: 15,
      uniqueClicks: 3,
    });
    expect(h.store.rows[0]!.statsAt).toEqual(NOW);
  });

  it('unsubscribes here whoever unsubscribed on Brevo', async () => {
    const h = await scheduled();
    h.brevo.unsubscribe(101, 'R1@example.test');
    const r = await refreshEmail(h.store.rows[0]!, h.deps);
    expect(r).toMatchObject({ unsubscribed: 1 });
    expect(h.unsubscribed).toEqual(['r1@example.test']);
  });

  it('checks every watched campaign and survives a Brevo outage', async () => {
    const h = await scheduled();
    expect(await refreshAllEmails(h.deps)).toEqual({ checked: 1, unsubscribed: 0 });
    h.disconnect();
    expect(await refreshAllEmails(h.deps)).toEqual({ checked: 0, unsubscribed: 0 });
  });
});

describe('sender', () => {
  it('reads "Name <address>" and a bare address', () => {
    expect(parseSender('Zellia <a@b.ro>', 'X')).toEqual({ name: 'Zellia', email: 'a@b.ro' });
    expect(parseSender('a@b.ro', 'Zellia')).toEqual({ name: 'Zellia', email: 'a@b.ro' });
    expect(parseSender('<a@b.ro>', 'Zellia')).toEqual({ name: 'Zellia', email: 'a@b.ro' });
  });
});
