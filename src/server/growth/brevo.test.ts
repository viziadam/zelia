import { describe, expect, it } from 'vitest';
import { BrevoError, createLiveBrevo } from './brevo';

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown };

/** A fixture server: answers by "METHOD path" with a status and JSON body. */
function fixture(answers: Record<string, [number, unknown]>) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const key = `${init?.method ?? 'GET'} ${u.replace('https://api.brevo.com/v3', '').split('?')[0]}`;
    calls.push({
      url: u,
      method: init?.method ?? 'GET',
      headers: init?.headers as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const [status, body] = answers[key] ?? [404, {}];
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return { impl, calls };
}

describe('live Brevo adapter (fixture responses, no network)', () => {
  it('creates a list, imports contacts with their language and creates a scheduled campaign', async () => {
    const f = fixture({
      'POST /contacts/lists': [201, { id: 7 }],
      'POST /contacts/import': [202, { processId: 1 }],
      'POST /emailCampaigns': [201, { id: 55 }],
    });
    const b = createLiveBrevo('k'.repeat(30), f.impl);
    const listId = await b.createList('autumn-ro');
    await b.importContacts(listId, [{ email: 'a@example.test', locale: 'hu' }]);
    const id = await b.createCampaign({
      name: 'Autumn',
      subject: 'S',
      preheader: 'P',
      html: '<p>x</p>',
      sender: { name: 'Zellia', email: 'hello@shop.example' },
      listId,
      scheduledAt: new Date('2026-12-12T08:00:00Z'),
    });
    expect([listId, id]).toEqual([7, 55]);
    expect(f.calls[0]!.headers['api-key']).toBe('k'.repeat(30));
    expect(f.calls[1]!.body).toMatchObject({
      listIds: [7],
      updateExistingContacts: true,
      jsonBody: [{ email: 'a@example.test', attributes: { LANG: 'hu' } }],
    });
    expect(f.calls[2]!.body).toMatchObject({
      recipients: { listIds: [7] },
      scheduledAt: '2026-12-12T08:00:00.000Z',
      previewText: 'P',
    });
  });

  it('reads the statistics of a sent campaign', async () => {
    const f = fixture({
      'GET /emailCampaigns/55': [
        200,
        {
          status: 'sent',
          statistics: {
            globalStats: {
              sent: 100,
              delivered: 96,
              uniqueViews: 40,
              uniqueClicks: 8,
              unsubscriptions: 2,
              hardBounces: 3,
              softBounces: 1,
              complaints: 0,
            },
          },
        },
      ],
    });
    const r = await createLiveBrevo('k'.repeat(30), f.impl).getCampaign(55);
    expect(r.status).toBe('sent');
    expect(r.stats).toMatchObject({
      sent: 100,
      delivered: 96,
      uniqueViews: 40,
      unsubscriptions: 2,
    });
    expect(f.calls[0]!.url).toContain('statistics=globalStats');
  });

  it('lists the blocklisted contacts only', async () => {
    const f = fixture({
      'GET /contacts/lists/7/contacts': [
        200,
        {
          contacts: [
            { email: 'Gone@Example.test', emailBlacklisted: true },
            { email: 'stays@example.test', emailBlacklisted: false },
          ],
        },
      ],
    });
    expect(await createLiveBrevo('k'.repeat(30), f.impl).blockedContacts(7)).toEqual([
      'gone@example.test',
    ]);
  });

  it('tells a bad key, a rejection and an outage apart, and never puts the key in the message', async () => {
    const key = 'secretkey'.repeat(4);
    const code = async (status: number) => {
      const f = fixture({ 'POST /contacts/lists': [status, {}] });
      try {
        await createLiveBrevo(key, f.impl).createList('x');
      } catch (e) {
        expect(e).toBeInstanceOf(BrevoError);
        expect((e as Error).message).not.toContain(key);
        return (e as BrevoError).code;
      }
    };
    expect(await code(401)).toBe('unauthorized');
    expect(await code(400)).toBe('rejected');
    expect(await code(503)).toBe('unavailable');
    const down = createLiveBrevo(key, (async () => {
      throw new Error('boom');
    }) as typeof fetch);
    await expect(down.createList('x')).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('ping is false for a refused key and true otherwise', async () => {
    expect(
      await createLiveBrevo('k'.repeat(30), fixture({ 'GET /account': [200, {}] }).impl).ping(),
    ).toBe(true);
    expect(
      await createLiveBrevo('k'.repeat(30), fixture({ 'GET /account': [401, {}] }).impl).ping(),
    ).toBe(false);
  });
});
