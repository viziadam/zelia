/**
 * The e-mail channel of a campaign (S9.3): AI draft → quality gate → owner edits → test mail → approval →
 * Brevo list, campaign and schedule → statistics and unsubscribes read back. Nothing reaches Brevo before the
 * approval: drafting, editing and the test mail never call it. Dependencies are injected so the whole chain runs
 * in unit tests with the in-memory stores, the mock Brevo and the mock AI.
 */
import {
  canMoveEmail,
  checkSchedule,
  dailyLimitCheck,
  normalizeSubjects,
  parseStats,
  renderCampaignEmail,
  validateCopy,
  BREVO_UNSUBSCRIBE,
  DEFAULT_DAILY_LIMIT,
  type EmailCopy,
  type EmailLocale,
  type EmailStats,
  type EmailStatus,
  type MailProduct,
  type SellerInfo,
} from '@/domain/growth/email-campaign';
import { EMPTY_DEFINITION, eligibleContacts, parseDefinition } from '@/domain/growth/segments';
import type { PriceFacts } from '@/domain/growth/quality-checks';
import { formatMoney } from '@/domain/money';
import type { EmailColors } from '@/domain/email-layout';
import type { Prisma } from '@/generated/prisma/client';
import { localizedPath } from '@/i18n/paths';
import { prisma } from '@/server/db';
import { loadPromptContext, makeTask, type PromptContext } from '@/server/ai/prompt';
import { emailCampaignV1 } from '@/server/ai/prompts/email-campaign.v1';
import { runQualityGate } from '@/server/ai/quality-gate';
import { liveDeps, runAi, type AiDeps } from '@/server/ai/runner';
import { emailColors } from '@/server/email/shared';
import { resolveMail } from '@/server/email/transport';
import { unsubscribeAddress } from '@/server/newsletter';
import { getStoreInfo } from '@/server/store-settings';
import { getBrevo, type BrevoAdapter, type BrevoContact } from './brevo';
import { bucharestDay } from './gsc-run';
import { consentContext, loadContacts } from './segments';

export type EmailRow = {
  id: string;
  campaignId: string;
  locale: EmailLocale;
  status: EmailStatus;
  copy: EmailCopy;
  skus: string[];
  aiGenerated: boolean;
  aiJobId: string | null;
  issues: string[];
  approvedBy: string | null;
  approvedAt: Date | null;
  testSentAt: Date | null;
  recipients: number;
  scheduledAt: Date | null;
  brevoListId: number | null;
  brevoCampaignId: number | null;
  stats: EmailStats;
  statsAt: Date | null;
};

export interface EmailStore {
  get(campaignId: string, locale: EmailLocale): Promise<EmailRow | null>;
  /** Creates the row or changes the given fields of it. */
  save(
    campaignId: string,
    locale: EmailLocale,
    patch: Partial<Omit<EmailRow, 'id' | 'campaignId' | 'locale'>>,
  ): Promise<EmailRow>;
  /** Recipients already scheduled for a Bucharest day (every campaign), for the daily send limit. */
  scheduledOn(day: string): Promise<number>;
  /** Scheduled campaigns and the ones sent within the last two weeks: their statistics keep changing. */
  watching(now: Date): Promise<EmailRow[]>;
}

export type CampaignInfo = {
  id: string;
  name: string;
  goal: string;
  utmCampaign: string;
  hasEmailChannel: boolean;
  /** Facts about the offer that the text may state; empty without a coupon. */
  offer: { text: string; percents: number[]; amountsBani: number[] };
};

export type ProductBlock = MailProduct & { priceBani: number; description: string };

export type Shop = {
  brand: string;
  siteUrl: string;
  seller: SellerInfo;
  /** `Name <address>`: the sender of mail. */
  from: string;
  colors: EmailColors;
};

export type EmailDeps = {
  now(): Date;
  store: EmailStore;
  campaign(id: string): Promise<CampaignInfo | null>;
  products(skus: readonly string[], locale: EmailLocale): Promise<ProductBlock[]>;
  /** Eligible recipients of the campaign's segment in the language: the consent filter is applied here. */
  recipients(campaignId: string, locale: EmailLocale): Promise<BrevoContact[]>;
  shop(): Promise<Shop>;
  brevo(): Promise<BrevoAdapter | null>;
  ai: AiDeps;
  promptContext(locale: EmailLocale): Promise<PromptContext>;
  sendMail(to: string, mail: { subject: string; html: string; text: string }): Promise<boolean>;
  unsubscribe(email: string): Promise<'unsubscribed' | 'recorded' | 'already'>;
  dailyLimit(): Promise<number>;
};

// ---- drafting ------------------------------------------------------------------------------------------------

export type DraftResult =
  | { status: 'ok'; issues: string[] }
  | { status: 'no_campaign' | 'locked' | 'no_products' | 'not_connected' | 'budget' | 'failed' };

function gateFacts(products: readonly ProductBlock[], offer: CampaignInfo['offer'], host: string) {
  const prices: PriceFacts = {
    amounts: { RON: [...products.map((p) => p.priceBani), ...offer.amountsBani], HUF: [] },
    percents: [...offer.percents],
  };
  return {
    prices,
    product: { text: products.map((p) => `${p.name}\n${p.description}`).join('\n') },
    links: { ownHosts: host ? [host] : [], requireUtm: false },
  };
}

/**
 * Asks the AI for the copy (three subjects, preheader, headline, intro, button), then runs the quality gate over the
 * body. The owner sees the gate's reasons next to the draft. The draft is never approved here.
 */
export async function generateEmailDraft(
  a: { campaignId: string; locale: EmailLocale; skus: string[]; now?: boolean },
  deps: EmailDeps,
): Promise<DraftResult> {
  const campaign = await deps.campaign(a.campaignId);
  if (!campaign || !campaign.hasEmailChannel) return { status: 'no_campaign' };
  const existing = await deps.store.get(a.campaignId, a.locale);
  if (existing && existing.status !== 'draft') return { status: 'locked' };
  const products = await deps.products(a.skus, a.locale);
  if (a.skus.length && !products.length) return { status: 'no_products' };

  const ctx = await deps.promptContext(a.locale);
  const out = await runAi(
    makeTask(emailCampaignV1, ctx),
    {
      locale: a.locale,
      campaignName: campaign.name,
      goal: campaign.goal,
      offer: campaign.offer.text,
      products: products.map((p) => ({ name: p.name, price: p.price, description: p.description })),
    },
    { now: a.now ?? true, deps: deps.ai },
  );
  if (out.status === 'skipped')
    return { status: out.reason === 'not_connected' ? 'not_connected' : 'budget' };
  if (out.status !== 'done') return { status: 'failed' };

  const o = out.output;
  const copy: EmailCopy = {
    subjects: normalizeSubjects(o.subjects),
    subjectIndex: 0,
    preheader: o.preheader.trim(),
    headline: o.headline.trim(),
    intro: o.intro.trim(),
    cta: o.cta.trim(),
  };
  const shop = await deps.shop();
  const host = (() => {
    try {
      return new URL(shop.siteUrl).hostname;
    } catch {
      return '';
    }
  })();
  const gate = await runQualityGate(
    {
      channel: 'email',
      field: 'body',
      locale: a.locale,
      text: `${copy.headline}\n\n${copy.intro}`,
    },
    {
      facts: gateFacts(products, campaign.offer, host),
      deps: deps.ai,
      voice: ctx.voice,
      glossary: ctx.glossary,
    },
  );
  const issues = [
    ...Object.entries(validateCopy(copy)).map(([field, code]) => `${field}:${code}`),
    ...gate.reasons,
  ];
  await deps.store.save(a.campaignId, a.locale, {
    copy,
    skus: products.map((p) => p.sku),
    aiGenerated: true,
    aiJobId: out.jobId,
    issues,
    status: 'draft',
    testSentAt: null,
  });
  return { status: 'ok', issues };
}

/** The owner's edits. Only a draft can change; an edit means the test mail has to be sent again. */
export async function saveEmailCopy(
  a: { campaignId: string; locale: EmailLocale; copy: EmailCopy; skus: string[] },
  deps: EmailDeps,
): Promise<
  | { ok: true }
  | { ok: false; code: 'no_campaign' | 'locked' }
  | { ok: false; code: 'invalid'; errors: Record<string, string> }
> {
  const campaign = await deps.campaign(a.campaignId);
  if (!campaign || !campaign.hasEmailChannel) return { ok: false, code: 'no_campaign' };
  const existing = await deps.store.get(a.campaignId, a.locale);
  if (existing && existing.status !== 'draft') return { ok: false, code: 'locked' };
  const copy: EmailCopy = {
    ...a.copy,
    subjects: normalizeSubjects(a.copy.subjects),
  };
  const errors = validateCopy(copy);
  if (Object.keys(errors).length) return { ok: false, code: 'invalid', errors };
  await deps.store.save(a.campaignId, a.locale, {
    copy,
    skus: a.skus,
    status: 'draft',
    testSentAt: null,
    issues: [],
  });
  return { ok: true };
}

// ---- rendering and the test mail -------------------------------------------------------------------------------

export async function renderEmail(
  row: Pick<EmailRow, 'copy' | 'skus' | 'locale'>,
  utmCampaign: string,
  unsubscribeHref: string,
  deps: Pick<EmailDeps, 'products' | 'shop'>,
) {
  const shop = await deps.shop();
  const products = await deps.products(row.skus, row.locale);
  return renderCampaignEmail({
    locale: row.locale,
    brand: shop.brand,
    copy: row.copy,
    products,
    seller: shop.seller,
    shopUrl: `${shop.siteUrl}${localizedPath(row.locale, '/')}`,
    utmCampaign,
    unsubscribeHref,
    colors: shop.colors,
  });
}

/** Sends the draft to the given addresses (the owner's own) through the shop's mail, not through Brevo. */
export async function sendEmailTest(
  a: { campaignId: string; locale: EmailLocale; to: string[] },
  deps: EmailDeps,
): Promise<
  | { ok: true; sent: number }
  | { ok: false; code: 'no_campaign' | 'no_draft' | 'invalid' | 'no_transport' }
> {
  const campaign = await deps.campaign(a.campaignId);
  if (!campaign) return { ok: false, code: 'no_campaign' };
  const row = await deps.store.get(a.campaignId, a.locale);
  if (!row) return { ok: false, code: 'no_draft' };
  if (Object.keys(validateCopy(row.copy)).length) return { ok: false, code: 'invalid' };
  const shop = await deps.shop();
  const mail = await renderEmail(
    row,
    campaign.utmCampaign,
    `${shop.siteUrl}${localizedPath(row.locale, '/')}`,
    deps,
  );
  let sent = 0;
  for (const to of new Set(a.to)) {
    if (await deps.sendMail(to, { ...mail, subject: `[TEST] ${mail.subject}` })) sent++;
  }
  if (!sent) return { ok: false, code: 'no_transport' };
  await deps.store.save(a.campaignId, a.locale, { testSentAt: deps.now() });
  return { ok: true, sent };
}

// ---- approval --------------------------------------------------------------------------------------------------

export type ApproveResult =
  | { ok: true; recipients: number; brevoCampaignId: number }
  | {
      ok: false;
      code:
        | 'no_campaign'
        | 'no_draft'
        | 'locked'
        | 'invalid'
        | 'test_required'
        | 'too_soon'
        | 'too_far'
        | 'not_connected'
        | 'no_recipients'
        | 'over_limit'
        | 'brevo_failed';
      /** Over the daily limit: how many recipients do not fit that day. */
      over?: number;
    };

/**
 * The owner's approval: from here Brevo gets the eligible recipients (language attribute only), the finished mail
 * and the send time. A draft that was not test-sent, was edited since, or does not fit the day's send limit is
 * refused.
 */
export async function approveEmail(
  a: { campaignId: string; locale: EmailLocale; at: Date; adminId: string },
  deps: EmailDeps,
): Promise<ApproveResult> {
  const campaign = await deps.campaign(a.campaignId);
  if (!campaign || !campaign.hasEmailChannel) return { ok: false, code: 'no_campaign' };
  const row = await deps.store.get(a.campaignId, a.locale);
  if (!row) return { ok: false, code: 'no_draft' };
  if (!canMoveEmail(row.status, 'scheduled')) return { ok: false, code: 'locked' };
  if (Object.keys(validateCopy(row.copy)).length) return { ok: false, code: 'invalid' };
  if (!row.testSentAt) return { ok: false, code: 'test_required' };
  const when = checkSchedule(a.at, deps.now());
  if (when === 'too_soon' || when === 'too_far') return { ok: false, code: when };
  if (when === 'invalid') return { ok: false, code: 'too_soon' };

  const brevo = await deps.brevo();
  if (!brevo) return { ok: false, code: 'not_connected' };
  const contacts = await deps.recipients(a.campaignId, a.locale);
  if (!contacts.length) return { ok: false, code: 'no_recipients' };
  const limit = dailyLimitCheck({
    limit: await deps.dailyLimit(),
    alreadyScheduled: await deps.store.scheduledOn(bucharestDay(a.at)),
    recipients: contacts.length,
  });
  if (!limit.ok) return { ok: false, code: 'over_limit', over: limit.over };

  const shop = await deps.shop();
  const mail = await renderEmail(row, campaign.utmCampaign, BREVO_UNSUBSCRIBE, deps);
  const sender = parseSender(shop.from, shop.brand);
  let listId: number;
  let brevoCampaignId: number;
  try {
    listId = await brevo.createList(`${campaign.utmCampaign}-${a.locale}`);
    await brevo.importContacts(listId, contacts);
    brevoCampaignId = await brevo.createCampaign({
      name: `${campaign.name} (${a.locale})`,
      subject: mail.subject,
      preheader: row.copy.preheader,
      html: mail.html,
      sender,
      listId,
      scheduledAt: a.at,
    });
  } catch {
    return { ok: false, code: 'brevo_failed' };
  }
  await deps.store.save(a.campaignId, a.locale, {
    status: 'scheduled',
    approvedBy: a.adminId,
    approvedAt: deps.now(),
    scheduledAt: a.at,
    recipients: contacts.length,
    brevoListId: listId,
    brevoCampaignId,
  });
  return { ok: true, recipients: contacts.length, brevoCampaignId };
}

/** `Name <a@b.c>` or a bare address, as the sender Brevo wants. */
export function parseSender(from: string, brand: string): { name: string; email: string } {
  const m = /^\s*(.*?)\s*<([^<>\s]+)>\s*$/.exec(from);
  if (m) return { name: m[1] || brand, email: m[2]! };
  return { name: brand, email: from.trim() };
}

// ---- reading back ----------------------------------------------------------------------------------------------

export type RefreshResult = { stats: EmailStats; sent: boolean; unsubscribed: number } | null;

/** Statistics and unsubscribes of one scheduled or sent campaign. Never throws: Brevo may be down. */
export async function refreshEmail(row: EmailRow, deps: EmailDeps): Promise<RefreshResult> {
  if (row.brevoCampaignId === null || row.brevoListId === null) return null;
  const brevo = await deps.brevo();
  if (!brevo) return null;
  try {
    const state = await brevo.getCampaign(row.brevoCampaignId);
    const sent = state.status === 'sent' || state.status === 'archive';
    await deps.store.save(row.campaignId, row.locale, {
      stats: state.stats,
      statsAt: deps.now(),
      ...(sent && canMoveEmail(row.status, 'sent') ? { status: 'sent' as const } : {}),
    });
    let unsubscribed = 0;
    for (const email of await brevo.blockedContacts(row.brevoListId)) {
      const r = await deps.unsubscribe(email);
      if (r !== 'already') unsubscribed++;
    }
    return { stats: state.stats, sent, unsubscribed };
  } catch {
    return null;
  }
}

export async function refreshAllEmails(
  deps: EmailDeps,
): Promise<{ checked: number; unsubscribed: number }> {
  let checked = 0;
  let unsubscribed = 0;
  for (const row of await deps.store.watching(deps.now())) {
    const r = await refreshEmail(row, deps);
    if (r) {
      checked++;
      unsubscribed += r.unsubscribed;
    }
  }
  return { checked, unsubscribed };
}

// ---- live ------------------------------------------------------------------------------------------------------

const DAY = 86_400_000;

type Row = Prisma.EmailSendGetPayload<Record<string, never>>;

const strings = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function toRow(r: Row): EmailRow {
  return {
    id: r.id,
    campaignId: r.campaignId,
    locale: r.locale,
    status: r.status as EmailStatus,
    copy: {
      subjects: strings(r.subjects),
      subjectIndex: r.subjectIndex,
      preheader: r.preheader,
      headline: r.headline,
      intro: r.intro,
      cta: r.cta,
    },
    skus: strings(r.skus),
    aiGenerated: r.aiGenerated,
    aiJobId: r.aiJobId,
    issues: strings(r.issues),
    approvedBy: r.approvedBy,
    approvedAt: r.approvedAt,
    testSentAt: r.testSentAt,
    recipients: r.recipients,
    scheduledAt: r.scheduledAt,
    brevoListId: r.brevoListId,
    brevoCampaignId: r.brevoCampaignId,
    stats: parseStats(r.stats),
    statsAt: r.statsAt,
  };
}

export const prismaEmailStore: EmailStore = {
  async get(campaignId, locale) {
    const r = await prisma.emailSend.findUnique({
      where: { campaignId_locale: { campaignId, locale } },
    });
    return r ? toRow(r) : null;
  },
  async save(campaignId, locale, p) {
    const { copy, skus, issues, stats, ...rest } = p;
    const data = {
      ...rest,
      ...(copy
        ? {
            subjects: copy.subjects as unknown as Prisma.InputJsonValue,
            subjectIndex: copy.subjectIndex,
            preheader: copy.preheader,
            headline: copy.headline,
            intro: copy.intro,
            cta: copy.cta,
          }
        : {}),
      ...(skus ? { skus: skus as unknown as Prisma.InputJsonValue } : {}),
      ...(issues ? { issues: issues as unknown as Prisma.InputJsonValue } : {}),
      ...(stats ? { stats: stats as unknown as Prisma.InputJsonValue } : {}),
    };
    const r = await prisma.emailSend.upsert({
      where: { campaignId_locale: { campaignId, locale } },
      create: { campaignId, locale, ...data },
      update: data,
    });
    return toRow(r);
  },
  async scheduledOn(day) {
    const mid = new Date(`${day}T12:00:00Z`);
    const rows = await prisma.emailSend.findMany({
      where: {
        status: { in: ['scheduled', 'sent'] },
        scheduledAt: { gte: new Date(mid.getTime() - DAY), lte: new Date(mid.getTime() + DAY) },
      },
      select: { scheduledAt: true, recipients: true },
    });
    return rows
      .filter((r) => r.scheduledAt && bucharestDay(r.scheduledAt) === day)
      .reduce((n, r) => n + r.recipients, 0);
  },
  async watching(now) {
    const rows = await prisma.emailSend.findMany({
      where: {
        OR: [
          { status: 'scheduled' },
          { status: 'sent', scheduledAt: { gte: new Date(now.getTime() - 14 * DAY) } },
        ],
        brevoCampaignId: { not: null },
      },
      take: 100,
    });
    return rows.map(toRow);
  },
};

async function campaignInfo(id: string): Promise<CampaignInfo | null> {
  const c = await prisma.campaign.findUnique({ where: { id } });
  if (!c) return null;
  const coupon = c.couponId ? await prisma.coupon.findUnique({ where: { id: c.couponId } }) : null;
  const offer: CampaignInfo['offer'] = { text: '', percents: [], amountsBani: [] };
  if (coupon?.enabled) {
    if (coupon.type === 'PERCENT') {
      const pct = coupon.value / 100;
      offer.text = `Coupon code ${coupon.code}: ${pct}% off`;
      offer.percents = Number.isInteger(pct) ? [pct] : [];
    } else if (coupon.type === 'FIXED') {
      offer.text = `Coupon code ${coupon.code}: ${(coupon.value / 100).toFixed(2)} RON off`;
      offer.amountsBani = [coupon.value];
    } else offer.text = `Coupon code ${coupon.code}: free shipping`;
  }
  return {
    id: c.id,
    name: c.name,
    goal: c.goal,
    utmCampaign: c.utmCampaign,
    hasEmailChannel: c.channels.includes('email'),
    offer,
  };
}

async function liveProducts(skus: readonly string[], locale: EmailLocale): Promise<ProductBlock[]> {
  if (!skus.length) return [];
  const { siteUrl } = await getStoreInfo();
  const rows = await prisma.product.findMany({
    where: { sku: { in: [...skus] }, status: 'ACTIVE' },
    include: { translations: true, images: { orderBy: { position: 'asc' }, take: 1 } },
  });
  const out: ProductBlock[] = [];
  for (const sku of skus) {
    const p = rows.find((r) => r.sku === sku);
    if (!p) continue;
    const t =
      p.translations.find((x) => x.locale === locale) ??
      p.translations.find((x) => x.locale === 'ro');
    if (!t) continue;
    const img = p.images[0]?.url;
    out.push({
      sku,
      name: t.name,
      priceBani: p.priceBani,
      price: formatMoney(p.priceBani, locale),
      url: `${siteUrl}${localizedPath(locale, '/p/[slug]', { slug: t.slug })}`,
      imageUrl: img
        ? /^https?:\/\//i.test(img)
          ? img
          : `${siteUrl}${img.startsWith('/') ? '' : '/'}${img}`
        : null,
      description: (t.descriptionShort ?? '').slice(0, 300),
    });
  }
  return out;
}

async function liveRecipients(campaignId: string, locale: EmailLocale): Promise<BrevoContact[]> {
  const c = await prisma.campaign.findUnique({
    where: { id: campaignId },
    select: { segmentId: true },
  });
  const seg = c?.segmentId ? await prisma.segment.findUnique({ where: { id: c.segmentId } }) : null;
  const def = seg
    ? parseDefinition(seg.definition)
    : { ...EMPTY_DEFINITION, source: 'subscribers' as const };
  const now = new Date();
  return eligibleContacts(await loadContacts(now), def, await consentContext(now))
    .filter((x) => x.locale === locale)
    .map((x) => ({ email: x.email, locale }));
}

const DAILY_LIMIT_KEY = 'brevo.dailyLimit';
export async function getDailyLimit(): Promise<number> {
  const row = await prisma.setting.findUnique({ where: { key: DAILY_LIMIT_KEY } });
  const n = (row?.value as { limit?: unknown } | null)?.limit;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 ? n : DEFAULT_DAILY_LIMIT;
}
export async function saveDailyLimit(limit: number): Promise<void> {
  await prisma.setting.upsert({
    where: { key: DAILY_LIMIT_KEY },
    create: { key: DAILY_LIMIT_KEY, value: { limit } },
    update: { value: { limit } },
  });
}

export async function liveEmailDeps(): Promise<EmailDeps> {
  return {
    now: () => new Date(),
    store: prismaEmailStore,
    campaign: campaignInfo,
    products: liveProducts,
    recipients: liveRecipients,
    shop: async () => {
      const info = await getStoreInfo();
      return {
        brand: info.brandName,
        siteUrl: info.siteUrl,
        seller: { name: info.seller.name, address: info.seller.address, taxId: info.seller.taxId },
        from: (await resolveMail(info.brandName)).from,
        colors: emailColors,
      };
    },
    brevo: getBrevo,
    ai: await liveDeps(),
    promptContext: (locale) =>
      loadPromptContext(emailCampaignV1, locale, { learningsArea: 'email' }),
    sendMail: async (to, mail) => {
      const brand = (await getStoreInfo()).brandName;
      const { transport, from } = await resolveMail(brand);
      if (!transport) return false;
      try {
        await transport.send({ to, from, ...mail });
        return true;
      } catch {
        return false;
      }
    },
    unsubscribe: (email) => unsubscribeAddress(email),
    dailyLimit: getDailyLimit,
  };
}
