/**
 * Brevo (marketing e-mail) behind an adapter (S9.3): contact lists, campaigns, statistics and the people who
 * unsubscribed there. The shop talks to `BrevoAdapter` only; the live one calls api.brevo.com, the mock keeps
 * everything in memory (development, tests, e2e). Without a key nothing is connected ("nincs bekötve").
 */
import { parseStats, type EmailLocale, type EmailStats } from '@/domain/growth/email-campaign';
import { prisma } from '@/server/db';
import { decryptSecret, encryptSecret } from '@/server/crypto';
import { ensureBrevoConnection } from '@/server/suppliers/runs';

export type BrevoContact = { email: string; locale: EmailLocale };

export type BrevoCampaignInput = {
  name: string;
  subject: string;
  preheader: string;
  html: string;
  sender: { name: string; email: string };
  listId: number;
  scheduledAt: Date;
};

export type BrevoCampaignState = {
  /** Brevo's own status: draft, queued, in_process, sent, suspended, archive … */
  status: string;
  stats: EmailStats;
};

export type BrevoErrorCode = 'unauthorized' | 'rejected' | 'unavailable';
export class BrevoError extends Error {
  constructor(
    readonly code: BrevoErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface BrevoAdapter {
  readonly kind: 'live' | 'mock';
  /** Whether the key works. */
  ping(): Promise<boolean>;
  createList(name: string): Promise<number>;
  /** Adds the contacts to the list with their language; existing ones are updated. */
  importContacts(listId: number, contacts: readonly BrevoContact[]): Promise<void>;
  /** Creates the campaign with its send time: from then on Brevo sends it. */
  createCampaign(input: BrevoCampaignInput): Promise<number>;
  getCampaign(id: number): Promise<BrevoCampaignState>;
  /** Addresses of the list that have unsubscribed or were blocked on Brevo's side. */
  blockedContacts(listId: number): Promise<string[]>;
}

// ---- live ------------------------------------------------------------------------------------------------------

const BASE = 'https://api.brevo.com/v3';

type Fetch = typeof fetch;

export function createLiveBrevo(apiKey: string, fetchImpl: Fetch = fetch): BrevoAdapter {
  async function call(method: string, path: string, body?: unknown): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${BASE}${path}`, {
        method,
        headers: {
          'api-key': apiKey,
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new BrevoError('unavailable', 'Brevo is not reachable');
    }
    if (res.status === 401 || res.status === 403)
      throw new BrevoError('unauthorized', 'Brevo key refused');
    if (res.status >= 500 || res.status === 429)
      throw new BrevoError('unavailable', `Brevo ${res.status}`);
    if (!res.ok) throw new BrevoError('rejected', `Brevo ${res.status}`);
    if (res.status === 204) return {};
    return (await res.json().catch(() => ({}))) as unknown;
  }
  const num = (v: unknown): number => {
    const n = (v as { id?: unknown } | null)?.id;
    if (typeof n !== 'number') throw new BrevoError('rejected', 'Brevo answered without an id');
    return n;
  };
  return {
    kind: 'live',
    async ping() {
      try {
        await call('GET', '/account');
        return true;
      } catch (e) {
        if (e instanceof BrevoError && e.code === 'unauthorized') return false;
        throw e;
      }
    },
    async createList(name) {
      // folder 1 is the default "Your first folder" of every Brevo account
      return num(await call('POST', '/contacts/lists', { name, folderId: 1 }));
    },
    async importContacts(listId, contacts) {
      if (!contacts.length) return;
      await call('POST', '/contacts/import', {
        jsonBody: contacts.map((c) => ({ email: c.email, attributes: { LANG: c.locale } })),
        listIds: [listId],
        updateExistingContacts: true,
        emptyContactsAttributes: false,
      });
    },
    async createCampaign(i) {
      return num(
        await call('POST', '/emailCampaigns', {
          name: i.name,
          subject: i.subject,
          previewText: i.preheader,
          sender: i.sender,
          htmlContent: i.html,
          recipients: { listIds: [i.listId] },
          scheduledAt: i.scheduledAt.toISOString(),
        }),
      );
    },
    async getCampaign(id) {
      const r = (await call('GET', `/emailCampaigns/${id}?statistics=globalStats`)) as {
        status?: unknown;
        statistics?: { globalStats?: unknown };
      };
      return {
        status: typeof r.status === 'string' ? r.status : 'unknown',
        stats: parseStats(r.statistics?.globalStats),
      };
    },
    async blockedContacts(listId) {
      const out: string[] = [];
      for (let offset = 0; offset < 10_000; offset += 500) {
        const r = (await call(
          'GET',
          `/contacts/lists/${listId}/contacts?limit=500&offset=${offset}`,
        )) as { contacts?: { email?: unknown; emailBlacklisted?: unknown }[] };
        const page = r.contacts ?? [];
        for (const c of page)
          if (c.emailBlacklisted === true && typeof c.email === 'string')
            out.push(c.email.toLowerCase());
        if (page.length < 500) break;
      }
      return out;
    },
  };
}

// ---- mock ------------------------------------------------------------------------------------------------------

export type MockBrevo = BrevoAdapter & {
  /** Every call, in order (`name:detail`), so tests can see what did and did not happen. */
  readonly calls: string[];
  readonly lists: Map<
    number,
    { name: string; contacts: Map<string, EmailLocale>; blocked: Set<string> }
  >;
  readonly campaigns: Map<number, BrevoCampaignInput & { status: string; stats: EmailStats }>;
  /** A recipient clicks "unsubscribe" in the mail. */
  unsubscribe(listId: number, email: string): void;
  /** The clock reaches the send time: scheduled campaigns become sent, with fixture statistics. */
  advance(now: Date): void;
};

export function createMockBrevo(): MockBrevo {
  const calls: string[] = [];
  const lists: MockBrevo['lists'] = new Map();
  const campaigns: MockBrevo['campaigns'] = new Map();
  let seq = 100;
  return {
    kind: 'mock',
    calls,
    lists,
    campaigns,
    async ping() {
      calls.push('ping');
      return true;
    },
    async createList(name) {
      const id = ++seq;
      calls.push(`createList:${id}`);
      lists.set(id, { name, contacts: new Map(), blocked: new Set() });
      return id;
    },
    async importContacts(listId, contacts) {
      calls.push(`importContacts:${listId}:${contacts.length}`);
      const l = lists.get(listId);
      if (!l) throw new BrevoError('rejected', 'no such list');
      for (const c of contacts) l.contacts.set(c.email.toLowerCase(), c.locale);
    },
    async createCampaign(i) {
      const id = ++seq;
      calls.push(`createCampaign:${id}`);
      if (!lists.has(i.listId)) throw new BrevoError('rejected', 'no such list');
      campaigns.set(id, { ...i, status: 'queued', stats: parseStats({}) });
      return id;
    },
    async getCampaign(id) {
      calls.push(`getCampaign:${id}`);
      const c = campaigns.get(id);
      if (!c) throw new BrevoError('rejected', 'no such campaign');
      return { status: c.status, stats: c.stats };
    },
    async blockedContacts(listId) {
      calls.push(`blockedContacts:${listId}`);
      return [...(lists.get(listId)?.blocked ?? [])];
    },
    unsubscribe(listId, email) {
      lists.get(listId)?.blocked.add(email.toLowerCase());
    },
    advance(now) {
      for (const c of campaigns.values()) {
        if (c.status !== 'queued' || c.scheduledAt.getTime() > now.getTime()) continue;
        const n = lists.get(c.listId)?.contacts.size ?? 0;
        const delivered = Math.max(0, n - Math.floor(n / 20));
        c.status = 'sent';
        c.stats = parseStats({
          sent: n,
          delivered,
          uniqueViews: Math.floor(delivered * 0.4),
          uniqueClicks: Math.floor(delivered * 0.1),
          unsubscriptions: Math.floor(n / 50),
          hardBounces: Math.floor(n / 40),
          softBounces: Math.floor(n / 40),
        });
      }
    },
  };
}

// ---- the connection ------------------------------------------------------------------------------------------

type Secrets = { apiKey?: string };
function open(sealed: string | null | undefined): Secrets {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    return { apiKey: typeof raw.apiKey === 'string' && raw.apiKey ? raw.apiKey : undefined };
  } catch {
    return {};
  }
}

/** Tests and development can use the mock (`BREVO_MOCK=1`); production never does. */
export const brevoMockEnabled = (): boolean =>
  process.env.BREVO_MOCK === '1' && process.env.NODE_ENV !== 'production';

export async function getBrevoKey(): Promise<string | null> {
  const row = await prisma.integrationConnection.findUnique({ where: { type: 'BREVO' } });
  return open(row?.encryptedCredentials).apiKey ?? null;
}

/** Stores the key (an empty value keeps the stored one; `clear` removes it). False for an unusable key. */
export async function saveBrevoKey(input: { apiKey: string; clear: boolean }): Promise<boolean> {
  const key = input.apiKey.trim();
  if (!input.clear && !key) return true;
  if (!input.clear && (key.length < 20 || key.length > 300 || /\s/.test(key))) return false;
  await ensureBrevoConnection();
  await prisma.integrationConnection.update({
    where: { type: 'BREVO' },
    data: {
      encryptedCredentials: input.clear ? null : encryptSecret(JSON.stringify({ apiKey: key })),
      enabled: true,
      lastTestAt: null,
      lastTestOk: null,
    },
  });
  return true;
}

let shared: MockBrevo | null = null;
/** One mock per process, so a campaign created by one request is found by the next. */
export function sharedMockBrevo(): MockBrevo {
  return (shared ??= createMockBrevo());
}
export function resetSharedMockBrevo(): void {
  shared = null;
}

export type BrevoMode = 'live' | 'mock' | 'not_connected';

/** The adapter to use, or null while nothing is connected: no key means no Brevo call. */
export async function getBrevo(): Promise<BrevoAdapter | null> {
  if (brevoMockEnabled()) return sharedMockBrevo();
  const key = await getBrevoKey();
  return key ? createLiveBrevo(key) : null;
}

export async function getBrevoMode(): Promise<BrevoMode> {
  if (brevoMockEnabled()) return 'mock';
  return (await getBrevoKey()) ? 'live' : 'not_connected';
}
