import type { Prisma } from '@/generated/prisma/client';
import { prisma } from '@/server/db';

/** The supplier connection row, created on first use so runs and logs have somewhere to hang. */
export async function ensureSupplierConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'SUPPLIER' },
    update: {},
    create: { type: 'SUPPLIER', adapterId: 'manual', config: {}, enabled: true },
  });
}

/** The invoicing connection row, created on first use (manual invoicing until configured). */
export async function ensureInvoicingConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'INVOICING' },
    update: {},
    create: { type: 'INVOICING', adapterId: 'noop', config: {}, enabled: true },
  });
}

/** The Anthropic (AI) connection row, created on first use (S7.1). */
export async function ensureAnthropicConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'ANTHROPIC' },
    update: {},
    create: { type: 'ANTHROPIC', adapterId: 'anthropic', config: {}, enabled: true },
  });
}

/** The Brevo (marketing e-mail) connection row, created on first use (S9.3). */
export async function ensureBrevoConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'BREVO' },
    update: {},
    create: { type: 'BREVO', adapterId: 'brevo', config: {}, enabled: true },
  });
}

/** The Meta (Facebook and Instagram) connection row, created on first use (S9.4). */
export async function ensureMetaConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'META' },
    update: {},
    create: { type: 'META', adapterId: 'meta', config: {}, enabled: true },
  });
}

/** The ad accounts connection row, created on first use (S9.8). */
export async function ensureAdsConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'ADS' },
    update: {},
    create: { type: 'ADS', adapterId: 'ads', config: {}, enabled: true },
  });
}

/** The Google connection row, created on first use (S6.1). */
export async function ensureGoogleConnection() {
  return prisma.integrationConnection.upsert({
    where: { type: 'GOOGLE' },
    update: {},
    create: { type: 'GOOGLE', adapterId: 'google', config: {}, enabled: true },
  });
}

/** One integration run with its outcome (shown on the Integrations page). Never throws. */
export async function recordRun(a: {
  /** Which connection the run belongs to (the supplier by default). */
  connection?: 'SUPPLIER' | 'INVOICING' | 'GOOGLE' | 'ANTHROPIC' | 'BREVO' | 'META' | 'ADS';
  job: string;
  ok: boolean;
  stats?: Record<string, unknown>;
  error?: string | null;
  logs?: { level?: 'info' | 'warn' | 'error'; message: string; data?: Record<string, unknown> }[];
}): Promise<void> {
  try {
    const conn =
      a.connection === 'INVOICING'
        ? await ensureInvoicingConnection()
        : a.connection === 'GOOGLE'
          ? await ensureGoogleConnection()
          : a.connection === 'ANTHROPIC'
            ? await ensureAnthropicConnection()
            : a.connection === 'BREVO'
              ? await ensureBrevoConnection()
              : a.connection === 'META'
                ? await ensureMetaConnection()
                : a.connection === 'ADS'
                  ? await ensureAdsConnection()
                  : await ensureSupplierConnection();
    const now = new Date();
    const run = await prisma.integrationRun.create({
      data: {
        connectionId: conn.id,
        job: a.job,
        status: a.ok ? 'SUCCESS' : 'ERROR',
        startedAt: now,
        finishedAt: now,
        stats: (a.stats ?? {}) as Prisma.InputJsonValue,
        error: a.error ? a.error.slice(0, 500) : null,
      },
    });
    for (const l of a.logs ?? [])
      await prisma.integrationLog.create({
        data: {
          connectionId: conn.id,
          runId: run.id,
          level: l.level ?? 'info',
          message: l.message.slice(0, 500),
          data: (l.data ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
  } catch (e) {
    console.error(JSON.stringify({ level: 'error', msg: 'recordRun failed', error: String(e) }));
  }
}
