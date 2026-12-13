// Számlázz.hu Agent API adapter (skeleton, tested against the mock server). The XML shape follows
// the public "xmlszamla" description from memory, without a live account: every field that is not
// certain is marked TODO(verify-szamlazz-field).
import { baniToDecimalString } from '@/domain/vat';
import type { InvoiceDraft } from '@/domain/invoicing';
import { InvoicingError, callProvider, type InvoicingAdapter } from './adapter';

const BASE = 'https://www.szamlazz.hu/szamla/';

const esc = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
const tag = (name: string, value: string | number) => `<${name}>${esc(String(value))}</${name}>`;
const dec = (bani: number) => baniToDecimalString(bani);

/** VAT key of a line. TODO(verify-szamlazz-field): "AAM" = subjective exemption; others per mode. */
export const szamlazzVat = (rateBps: number): string =>
  rateBps === 0 ? 'AAM' : String(rateBps / 100);

const payMethod = (m: InvoiceDraft['paymentMethod']) => (m === 'cash' ? 'Készpénz' : 'Bankkártya');

export function buildSzamlazzInvoiceXml(
  d: InvoiceDraft,
  o: { apiKey: string; prefix: string },
): string {
  const items = d.lines
    .map(
      (l) =>
        '<tetel>' +
        tag('megnevezes', l.name) +
        tag('mennyiseg', l.quantity) +
        tag('mertekegyseg', 'db') +
        // Unit price is net in this API; the gross unit price is derived from the line.
        tag('nettoEgysar', dec(Math.round(l.netBani / l.quantity))) +
        tag('afakulcs', szamlazzVat(l.vatRateBps)) +
        tag('nettoErtek', dec(l.netBani)) +
        tag('afaErtek', dec(l.vatBani)) +
        tag('bruttoErtek', dec(l.lineGrossBani)) +
        '</tetel>',
    )
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<xmlszamla xmlns="http://www.szamlazz.hu/xmlszamla">' +
    '<beallitasok>' +
    tag('szamlaagentkulcs', o.apiKey) +
    tag('eszamla', 'true') +
    tag('szamlaLetoltes', 'false') +
    tag('valaszVerzio', '1') +
    '</beallitasok>' +
    '<fejlec>' +
    tag('keltDatum', d.issueDate) +
    tag('teljesitesDatum', d.fulfillmentDate) +
    tag('fizetesiHataridoDatum', d.dueDate) +
    tag('fizmod', payMethod(d.paymentMethod)) +
    // TODO(verify-szamlazz-field): a foreign-currency invoice needs the MNB rate (arfolyamBank, arfolyam).
    tag('penznem', d.currency) +
    tag('szamlaNyelve', 'hu') +
    tag('megjegyzes', d.comment) +
    tag('rendelesSzam', `ZELIA-${d.orderNumber}`) +
    (o.prefix ? tag('szamlaszamElotag', o.prefix) : '') +
    '</fejlec>' +
    '<elado></elado>' +
    '<vevo>' +
    tag('nev', d.buyer.name) +
    tag('orszag', 'Románia') +
    tag('irsz', d.buyer.postalCode) +
    tag('telepules', d.buyer.city) +
    tag('cim', d.buyer.street) +
    tag('email', d.buyer.email) +
    tag('sendEmail', 'false') +
    '</vevo>' +
    `<tetelek>${items}</tetelek>` +
    '</xmlszamla>'
  );
}

export function buildSzamlazzStornoXml(
  o: { apiKey: string },
  invoiceNumber: string,
  date: string,
): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<xmlszamlast xmlns="http://www.szamlazz.hu/xmlszamlast">' +
    `<beallitasok>${tag('szamlaagentkulcs', o.apiKey)}${tag('eszamla', 'true')}${tag('szamlaLetoltes', 'false')}</beallitasok>` +
    `<fejlec>${tag('szamlaszam', invoiceNumber)}${tag('keltDatum', date)}${tag('tipus', 'SS')}</fejlec>` +
    '</xmlszamlast>'
  );
}

export function createSzamlazzAdapter(
  setup: { apiKey: string | null; prefix: string; baseUrl?: string },
  f: typeof fetch = fetch,
  today: () => string = () => new Date().toISOString().slice(0, 10),
): InvoicingAdapter {
  const url = setup.baseUrl ? `${setup.baseUrl.replace(/\/+$/, '')}/szamla/` : BASE;
  const post = async (field: string, filename: string, content: string) => {
    if (!setup.apiKey) throw new InvoicingError('not_configured');
    const form = new FormData();
    form.set(field, new Blob([content], { type: 'text/xml' }), filename);
    const res = await callProvider(f, url, { method: 'POST', body: form });
    // The service answers 200 and reports problems in headers.
    const error = res.headers.get('szlahu_error_code');
    if (error) {
      // TODO(verify-szamlazz-field): the code list; 3 is taken as a rejected key.
      throw new InvoicingError(error === '3' ? 'auth_failed' : `provider_${error.slice(0, 20)}`);
    }
    if (res.status === 401 || res.status === 403) throw new InvoicingError('auth_failed');
    if (!res.ok) throw new InvoicingError(`http_${res.status}`);
    return res;
  };

  return {
    id: 'szamlazz',
    async testConnection() {
      try {
        if (!setup.apiKey) return { ok: false, detail: 'not_configured' };
        // There is no ping: ask for the PDF of an invoice that does not exist. Only a rejected key
        // is a failure; "no such invoice" proves the key was accepted. TODO(verify-szamlazz-field)
        await post(
          'action-szamla_agent_pdf',
          'probe.xml',
          `<?xml version="1.0" encoding="UTF-8"?><xmlszamlapdf>${tag('szamlaagentkulcs', setup.apiKey)}${tag('szamlaszam', 'ZZ-PROBE-0')}</xmlszamlapdf>`,
        ).catch((e) => {
          if (e instanceof InvoicingError && e.code.startsWith('provider_')) return;
          throw e;
        });
        return { ok: true, detail: 'szamlazz: connected' };
      } catch (e) {
        return { ok: false, detail: e instanceof InvoicingError ? e.code : 'error' };
      }
    },
    async createInvoice(draft) {
      const res = await post(
        'action-xmlagentxmlfile',
        'invoice.xml',
        buildSzamlazzInvoiceXml(draft, { apiKey: setup.apiKey ?? '', prefix: setup.prefix }),
      );
      const number = res.headers.get('szlahu_szamlaszam');
      if (!number) throw new InvoicingError('bad_response');
      return { status: 'issued', invoiceId: number, invoiceNumber: number, url: null };
    },
    async cancelInvoice(ref) {
      const number = ref.invoiceNumber ?? ref.invoiceId;
      const res = await post(
        'action-szamla_agent_st',
        'storno.xml',
        buildSzamlazzStornoXml({ apiKey: setup.apiKey ?? '' }, number, today()),
      );
      return { cancelNumber: res.headers.get('szlahu_szamlaszam') };
    },
    async getPdf(ref) {
      const number = ref.invoiceNumber ?? ref.invoiceId;
      const res = await post(
        'action-szamla_agent_pdf',
        'pdf.xml',
        `<?xml version="1.0" encoding="UTF-8"?><xmlszamlapdf>${tag('szamlaagentkulcs', setup.apiKey ?? '')}${tag('szamlaszam', number)}</xmlszamlapdf>`,
      );
      return {
        filename: `${number.replace(/[^\w.-]+/g, '_')}.pdf`,
        content: new Uint8Array(await res.arrayBuffer()),
      };
    },
  };
}
