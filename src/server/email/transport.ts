import nodemailer from 'nodemailer';

export type OutgoingEmail = {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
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

let cached: EmailTransport | null | undefined;

/**
 * SMTP when SMTP_HOST is set; the recording mock outside production; otherwise none (sending is then
 * logged as failed on the order, never silently dropped). Settings from the admin arrive in S1.14.
 */
export function getEmailTransport(): EmailTransport | null {
  if (cached !== undefined) return cached;
  const host = process.env.SMTP_HOST;
  if (host) {
    const port = Number(process.env.SMTP_PORT);
    cached = createSmtpTransport({
      host,
      port: Number.isInteger(port) && port > 0 ? port : 587,
      user: process.env.SMTP_USER || undefined,
      pass: process.env.SMTP_PASS || undefined,
    });
  } else if (process.env.NODE_ENV !== 'production') {
    cached = createMockTransport();
  } else {
    cached = null;
  }
  return cached;
}

/** Test hook. */
export function setEmailTransportForTests(t: EmailTransport | null | undefined): void {
  cached = t;
}

export function getMailFrom(brand: string): string {
  const from = process.env.MAIL_FROM;
  // TODO(owner-decision): sender address/domain (SPF/DKIM must be set up for it) – placeholder until chosen.
  return from || `${brand} <no-reply@localhost>`;
}
