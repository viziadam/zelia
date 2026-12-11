import nodemailer from 'nodemailer';
import { sha256Hex } from '@/server/crypto';
import { asInt, asString, getSettings } from '@/server/settings';
import { SETTING_KEYS as K, getSecret } from '@/server/store-settings';

export type OutgoingEmail = {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  /** Silent copy (e.g. the owner's mailbox), from the admin settings. */
  bcc?: string;
  attachments?: {
    filename: string;
    content: string;
    contentType: string;
    /** `base64` when `content` is binary data (e.g. an invoice PDF). */
    encoding?: 'base64';
  }[];
};

/** Anything that can deliver an e-mail. The shop talks to this interface only (SMTP today, other providers later). */
export interface EmailTransport {
  readonly kind: 'smtp' | 'mock';
  send(mail: OutgoingEmail): Promise<{ messageId: string | null }>;
}

export function createSmtpTransport(config: {
  host: string;
  port: number;
  user?: string;
  pass?: string;
}): EmailTransport {
  const client = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    // 465 is implicit TLS; 587/25 upgrade with STARTTLS.
    secure: config.port === 465,
    auth: config.user ? { user: config.user, pass: config.pass ?? '' } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return {
    kind: 'smtp',
    async send(mail) {
      const info = await client.sendMail(mail);
      return { messageId: typeof info.messageId === 'string' ? info.messageId : null };
    },
  };
}

/** Records what would have been sent. Development, tests and e2e only. */
export type MockTransport = EmailTransport & { readonly outbox: OutgoingEmail[] };

export function createMockTransport(): MockTransport {
  const outbox: OutgoingEmail[] = [];
  return {
    kind: 'mock',
    outbox,
    async send(mail) {
      outbox.push(mail);
      if (outbox.length > 200) outbox.shift();
      return { messageId: `mock-${outbox.length}` };
    },
  };
}

let override: EmailTransport | null | undefined;
let mock: EmailTransport | undefined;
const smtpCache = new Map<string, EmailTransport>();

export type MailSetup = { transport: EmailTransport | null; from: string; bcc: string | null };

/**
 * The transport, sender and silent copy for outgoing mail. The admin settings (S1.14) win over the
 * environment: SMTP when a host is set, otherwise the recording mock outside production, otherwise
 * none (sending is then logged as failed on the order, never silently dropped).
 */
export async function resolveMail(brand: string): Promise<MailSetup> {
  const s = await getSettings([K.mailHost, K.mailPort, K.mailUser, K.mailFrom, K.mailBcc]);
  // TODO(owner-decision): sender address/domain (SPF/DKIM must be set up for it) – placeholder until chosen.
  const from = asString(s[K.mailFrom]) || process.env.MAIL_FROM || `${brand} <no-reply@localhost>`;
  const bcc = asString(s[K.mailBcc]) || null;
  if (override !== undefined) return { transport: override, from, bcc };

  const host = asString(s[K.mailHost]) || process.env.SMTP_HOST || '';
  if (host) {
    const port = asInt(s[K.mailPort], 0) || Number(process.env.SMTP_PORT) || 587;
    const user = asString(s[K.mailUser]) || process.env.SMTP_USER || undefined;
    const pass = (await getSecret(K.mailPassword)) || process.env.SMTP_PASS || undefined;
    const key = sha256Hex(JSON.stringify([host, port, user, pass]));
    let t = smtpCache.get(key);
    if (!t) {
      t = createSmtpTransport({ host, port, user, pass });
      smtpCache.clear();
      smtpCache.set(key, t);
    }
    return { transport: t, from, bcc };
  }
  if (process.env.NODE_ENV !== 'production')
    return { transport: (mock ??= createMockTransport()), from, bcc };
  return { transport: null, from, bcc };
}

/** Test hook. */
export function setEmailTransportForTests(t: EmailTransport | null | undefined): void {
  override = t;
}
