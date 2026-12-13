// One local server standing in for both invoicing providers (SPEC 6.4): Billingo API v3 under
// /billingo/v3 and the Számlázz.hu agent endpoint under /szamla/. It checks the key, numbers the
// documents, keeps what it was sent, and can be told to fail, so the adapters and the order flow
// are tested without an account.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type MockDocument = {
  id: number;
  number: string;
  body: Record<string, unknown>;
  cancelled: boolean;
  cancelNumber: string | null;
};
export type MockSzamla = { number: string; xml: string; cancelled: boolean };

export const fakePdf = (label: string) =>
  Buffer.from(`%PDF-1.4\n% ${label}\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n`);

export async function startInvoicingMock(opts: { apiKey?: string } = {}) {
  const apiKey = opts.apiKey ?? 'key-test';
  const state = {
    partners: [] as Record<string, unknown>[],
    documents: [] as MockDocument[],
    szamlak: [] as MockSzamla[],
    failNext: 0,
    requests: [] as { method: string; path: string }[],
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<string>((resolve) => {
      const chunks: Buffer[] = [];
      req.on('data', (c: Buffer) => chunks.push(c));
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(body));
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://mock');
    state.requests.push({ method: req.method ?? 'GET', path: url.pathname });
    if (state.failNext > 0) {
      state.failNext--;
      return json(res, 500, { error: 'boom' });
    }

    // ── Billingo v3
    if (url.pathname.startsWith('/billingo/v3/')) {
      if (req.headers['x-api-key'] !== apiKey) return json(res, 401, { error: 'unauthorized' });
      const rest = url.pathname.slice('/billingo/v3/'.length);
      if (req.method === 'GET' && rest === 'document-blocks')
        return json(res, 200, { data: [{ id: 1, name: 'Block' }] });
      if (req.method === 'POST' && rest === 'partners') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        state.partners.push(body);
        return json(res, 201, { id: state.partners.length, ...body });
      }
      if (req.method === 'POST' && rest === 'documents') {
        const body = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
        const id = state.documents.length + 100;
        const doc = { id, number: `BIL-2026-${id}`, body, cancelled: false, cancelNumber: null };
        state.documents.push(doc);
        return json(res, 201, { id, invoice_number: doc.number });
      }
      const cancel = /^documents\/(\d+)\/cancel$/.exec(rest);
      if (req.method === 'POST' && cancel) {
        const doc = state.documents.find((d) => d.id === Number(cancel[1]));
        if (!doc) return json(res, 404, { error: 'not_found' });
        doc.cancelled = true;
        doc.cancelNumber = `${doc.number}-ST`;
        return json(res, 200, { id: doc.id + 1000, invoice_number: doc.cancelNumber });
      }
      const dl = /^documents\/(\d+)\/download$/.exec(rest);
      if (req.method === 'GET' && dl) {
        const doc = state.documents.find((d) => d.id === Number(dl[1]));
        if (!doc) return json(res, 404, { error: 'not_found' });
        res.statusCode = 200;
        res.setHeader('content-type', 'application/pdf');
        return void res.end(fakePdf(doc.number));
      }
      return json(res, 404, { error: 'not_found' });
    }

    // ── Számlázz.hu agent: multipart upload, answers in headers
    if (url.pathname === '/szamla/' && req.method === 'POST') {
      const raw = await readBody(req);
      const key = /<szamlaagentkulcs>([^<]*)<\/szamlaagentkulcs>/.exec(raw)?.[1];
      const fail = (code: string, message: string) => {
        res.statusCode = 200;
        res.setHeader('szlahu_error_code', code);
        res.setHeader('szlahu_error', encodeURIComponent(message));
        res.end('error');
      };
      if (key !== apiKey) return fail('3', 'bad key');
      if (raw.includes('name="action-xmlagentxmlfile"')) {
        const xml = /<xmlszamla[\s\S]*<\/xmlszamla>/.exec(raw)?.[0] ?? '';
        const prefix = /<szamlaszamElotag>([^<]*)</.exec(xml)?.[1] ?? 'SZ';
        const number = `${prefix}-2026-${state.szamlak.length + 1}`;
        state.szamlak.push({ number, xml, cancelled: false });
        res.statusCode = 200;
        res.setHeader('szlahu_szamlaszam', number);
        return void res.end('ok');
      }
      if (raw.includes('name="action-szamla_agent_st"')) {
        const number = /<szamlaszam>([^<]*)</.exec(raw)?.[1];
        const s = state.szamlak.find((x) => x.number === number);
        if (!s) return fail('7', 'no such invoice');
        s.cancelled = true;
        res.statusCode = 200;
        res.setHeader('szlahu_szamlaszam', `${s.number}-ST`);
        return void res.end('ok');
      }
      if (raw.includes('name="action-szamla_agent_pdf"')) {
        const number = /<szamlaszam>([^<]*)</.exec(raw)?.[1];
        const s = state.szamlak.find((x) => x.number === number);
        if (!s) return fail('7', 'no such invoice');
        res.statusCode = 200;
        res.setHeader('content-type', 'application/pdf');
        return void res.end(fakePdf(s.number));
      }
      return fail('99', 'unknown action');
    }
    json(res, 404, { error: 'not_found' });
  };

  const server: Server = createServer((req, res) => void handle(req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as AddressInfo).port;
  return {
    apiKey,
    baseUrl: `http://127.0.0.1:${port}`,
    state,
    failNext(n = 1) {
      state.failNext = n;
    },
    close: () =>
      new Promise<void>((r) => {
        server.close(() => r());
        server.closeAllConnections();
      }),
  };
}
export type InvoicingMock = Awaited<ReturnType<typeof startInvoicingMock>>;
