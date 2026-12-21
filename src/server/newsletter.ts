import { randomBytes } from 'node:crypto';
import {
  confirmationExpiresAt,
  isAbandonedCartDue,
  newsletterConfigFrom,
  nextSubscriptionStep,
  NEWSLETTER_SETTING_KEYS,
  storageOnlyProvider,
  type NewsletterConfig,
  type NewsletterProvider,
} from '@/domain/newsletter';
import { isEmail, normalizeEmail } from '@/domain/account';
import { staticPath } from '@/i18n/static-path';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';
import { absoluteUrl } from '@/server/email/send-account-email';
import { sendNewsletterEmail } from '@/server/email/send-newsletter-email';
import { sha256Hex } from '@/server/crypto';
import { signToken, verifyToken } from '@/server/signed-token';

type Db = Pick<typeof prisma, 'setting'>;

/** Where the list is mirrored to besides our own table (nowhere yet; see the provider adapter). */
let provider: NewsletterProvider = storageOnlyProvider;
export const setNewsletterProvider = (p: NewsletterProvider) => {
  provider = p;
};

const CONSENT_TEXT: Record<AppLocale, string> = {
  ro: 'Vreau să primesc newsletterul.',
  hu: 'Fel szeretnék iratkozni a hírlevélre.',
  en: 'I want to receive the newsletter.',
};

export async function loadNewsletterConfig(db: Db = prisma): Promise<NewsletterConfig> {
  const rows = await db.setting.findMany({
    where: { key: { in: Object.values(NEWSLETTER_SETTING_KEYS) }, encrypted: false },
  });
  return newsletterConfigFrom(Object.fromEntries(rows.map((r) => [r.key, r.value])));
}

// ───────────── Tokens ─────────────

/** One-click unsubscribe token: the subscriber id plus an HMAC of it. Needs no storage and never expires. */
export const unsubscribeToken = (subscriberId: string): string => signToken('unsub', subscriberId);

const pathFor = async (
  locale: AppLocale,
  href: '/newsletter/confirm' | '/newsletter/unsubscribe' | '/cart',
  token?: string,
) => {
  const path = staticPath(locale, href);
  return absoluteUrl(token ? `${path}?token=${encodeURIComponent(token)}` : path);
};

// ───────────── Subscribe / confirm / unsubscribe ─────────────

export type SubscribeSource = 'footer' | 'homepage' | 'checkout' | 'account';

/**
 * Starts (or repeats) the double opt-in. The caller always shows the same answer, whatever happens
 * here, so the form cannot be used to find out which addresses are on the list.
 */
export async function requestSubscription(args: {
  email: string;
  locale: AppLocale;
  source: SubscribeSource;
  now?: Date;
}): Promise<'sent' | 'skipped' | 'invalid'> {
  const email = normalizeEmail(args.email);
  if (!isEmail(email)) return 'invalid';
  const now = args.now ?? new Date();
  const existing = await prisma.newsletterSubscriber.findUnique({ where: { email } });
  const step = nextSubscriptionStep(
    existing ? { status: existing.status, requestedAt: existing.consentAt } : null,
    now,
  );
  if (step === 'skip') return 'skipped';

  const token = randomBytes(32).toString('base64url');
  const data = {
    status: 'PENDING' as const,
    locale: args.locale,
    doubleOptInToken: sha256Hex(token),
    consentAt: now,
    confirmedAt: null,
    unsubscribedAt: null,
    source: args.source,
    consentText: CONSENT_TEXT[args.locale],
  };
  await prisma.newsletterSubscriber.upsert({
    where: { email },
    create: { email, ...data },
    update: data,
  });
  const ok = await sendNewsletterEmail('newsletter_confirm', {
    to: email,
    locale: args.locale,
    url: await pathFor(args.locale, '/newsletter/confirm', token),
  });
  return ok ? 'sent' : 'skipped';
}

export type ConfirmResult = 'ok' | 'invalid' | 'expired';

export async function confirmSubscription(
  token: unknown,
  now = new Date(),
): Promise<ConfirmResult> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return 'invalid';
  const sub = await prisma.newsletterSubscriber.findUnique({
    where: { doubleOptInToken: sha256Hex(token) },
  });
  if (!sub) return 'invalid';
  if (sub.status === 'ACTIVE') return 'ok'; // the link was opened twice
  if (sub.status !== 'PENDING') return 'invalid';
  if (confirmationExpiresAt(sub.consentAt) < now) return 'expired';
  await prisma.$transaction(async (tx) => {
    await tx.newsletterSubscriber.update({
      where: { id: sub.id },
      data: { status: 'ACTIVE', confirmedAt: now },
    });
    await tx.consentLog.create({
      data: {
        subject: sub.email,
        kind: 'NEWSLETTER',
        granted: true,
        text: sub.consentText ?? CONSENT_TEXT[sub.locale],
        locale: sub.locale,
      },
    });
    await tx.customer.updateMany({
      where: { email: sub.email },
      data: { newsletterOptIn: true },
    });
  });
  await provider.upsert({ email: sub.email, locale: sub.locale });
  return 'ok';
}

async function markUnsubscribed(
  subscriber: {
    id: string;
    email: string;
    locale: AppLocale;
    status: string;
  },
  now: Date,
): Promise<void> {
  if (subscriber.status === 'UNSUBSCRIBED') return;
  await prisma.$transaction(async (tx) => {
    await tx.newsletterSubscriber.update({
      where: { id: subscriber.id },
      data: { status: 'UNSUBSCRIBED', unsubscribedAt: now, doubleOptInToken: null },
    });
    await tx.consentLog.create({
      data: {
        subject: subscriber.email,
        kind: 'NEWSLETTER',
        granted: false,
        text: CONSENT_TEXT[subscriber.locale],
        locale: subscriber.locale,
      },
    });
    await tx.customer.updateMany({
      where: { email: subscriber.email },
      data: { newsletterOptIn: false },
    });
  });
  await provider.remove(subscriber.email);
}

/**
 * An unsubscribe that happened elsewhere (the Brevo link of a marketing campaign, S9.3): the address is
 * unsubscribed here too, and an address we did not know yet is recorded as unsubscribed so no segment ever
 * mails it again (also not through the existing-customer exception). Idempotent.
 */
export async function unsubscribeAddress(
  rawEmail: string,
  now = new Date(),
): Promise<'unsubscribed' | 'recorded' | 'already'> {
  const email = normalizeEmail(rawEmail);
  const sub = await prisma.newsletterSubscriber.findUnique({ where: { email } });
  if (sub) {
    if (sub.status === 'UNSUBSCRIBED') return 'already';
    await markUnsubscribed(sub, now);
    return 'unsubscribed';
  }
  await prisma.$transaction(async (tx) => {
    await tx.newsletterSubscriber.create({
      data: {
        email,
        status: 'UNSUBSCRIBED',
        locale: 'ro',
        consentAt: now,
        unsubscribedAt: now,
        source: 'brevo',
      },
    });
    await tx.consentLog.create({
      data: {
        subject: email,
        kind: 'NEWSLETTER',
        granted: false,
        text: CONSENT_TEXT.ro,
        locale: 'ro',
      },
    });
    await tx.customer.updateMany({ where: { email }, data: { newsletterOptIn: false } });
  });
  return 'recorded';
}

/** The link in every marketing e-mail. Idempotent. */
export async function unsubscribeByToken(
  token: unknown,
  now = new Date(),
): Promise<'ok' | 'invalid'> {
  const id = verifyToken('unsub', token);
  if (!id) return 'invalid';
  const sub = await prisma.newsletterSubscriber.findUnique({ where: { id } });
  if (!sub) return 'invalid';
  await markUnsubscribed(sub, now);
  return 'ok';
}

/** The account setting: on starts the double opt-in (the address of an account is not yet proven), off unsubscribes. */
export async function syncCustomerPreference(args: {
  email: string;
  locale: AppLocale;
  wanted: boolean;
  source: SubscribeSource;
}): Promise<void> {
  try {
    if (args.wanted) {
      await requestSubscription({ email: args.email, locale: args.locale, source: args.source });
      return;
    }
    const sub = await prisma.newsletterSubscriber.findUnique({
      where: { email: normalizeEmail(args.email) },
    });
    if (sub) await markUnsubscribed(sub, new Date());
  } catch (err) {
    // the account change itself has already succeeded; the list catches up on the next change
    console.error(
      '[newsletter] sync failed:',
      err instanceof Error ? err.message : 'unknown error',
    );
  }
}

// ───────────── Abandoned-cart reminder ─────────────

const PASS_LIMIT = 100;

/**
 * Reminds signed-in customers who are confirmed subscribers of a cart they left. Each cart state is
 * reminded once (see `isAbandonedCartDue`); the claim is a compare-and-set on the cart's timestamps,
 * so two workers never send the same reminder twice. The reminder keeps the cart's own `updatedAt`
 * so sending it does not look like a customer change.
 */
export async function runAbandonedCartPass(now = new Date()): Promise<{ sent: number }> {
  const cfg = await loadNewsletterConfig();
  if (cfg.abandonedCartHours <= 0) return { sent: 0 };
  const carts = await prisma.cart.findMany({
    where: {
      customerId: { not: null },
      updatedAt: { lte: new Date(now.getTime() - cfg.abandonedCartHours * 3600_000) },
      items: { some: {} },
    },
    orderBy: { updatedAt: 'asc' },
    take: PASS_LIMIT,
    include: {
      customer: { select: { email: true, anonymizedAt: true } },
      items: {
        orderBy: { id: 'asc' },
        select: {
          quantity: true,
          product: { select: { translations: { select: { locale: true, name: true } } } },
        },
      },
    },
  });
  let sent = 0;
  for (const cart of carts) {
    const customer = cart.customer;
    if (!customer || customer.anonymizedAt) continue;
    if (
      !isAbandonedCartDue({
        delayHours: cfg.abandonedCartHours,
        now,
        updatedAt: cart.updatedAt,
        lastSentAt: cart.abandonedEmailSentAt,
        itemCount: cart.items.length,
      })
    )
      continue;
    const sub = await prisma.newsletterSubscriber.findUnique({ where: { email: customer.email } });
    if (!sub || sub.status !== 'ACTIVE') continue;
    const claimed = await prisma.cart.updateMany({
      where: {
        id: cart.id,
        updatedAt: cart.updatedAt,
        abandonedEmailSentAt: cart.abandonedEmailSentAt,
      },
      data: { abandonedEmailSentAt: now, updatedAt: cart.updatedAt },
    });
    if (claimed.count !== 1) continue;
    const locale = cart.locale as AppLocale;
    const items = cart.items.map((i) => ({
      name:
        i.product.translations.find((t) => t.locale === locale)?.name ??
        i.product.translations.find((t) => t.locale === 'ro')?.name ??
        '',
      quantity: i.quantity,
    }));
    const ok = await sendNewsletterEmail('abandoned_cart', {
      to: customer.email,
      locale,
      url: await pathFor(locale, '/cart'),
      unsubscribeUrl: await pathFor(
        sub.locale as AppLocale,
        '/newsletter/unsubscribe',
        unsubscribeToken(sub.id),
      ),
      items: items.filter((i) => i.name),
    });
    if (ok) sent++;
    else {
      // release the claim so the next pass tries again
      await prisma.cart.updateMany({
        where: { id: cart.id, abandonedEmailSentAt: now },
        data: { abandonedEmailSentAt: cart.abandonedEmailSentAt, updatedAt: cart.updatedAt },
      });
    }
  }
  return { sent };
}
