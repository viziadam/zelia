/** Parser of the National Bank of Romania daily reference-rate file (https://www.bnr.ro/nbrfxrates.xml). */

export type BnrRates = {
  /** Publishing day, YYYY-MM-DD. */
  date: string;
  /** RON per 1 EUR. */
  eurRon: number;
  /** RON per 1 HUF. */
  hufRon: number;
  /** HUF per 1 EUR, derived. */
  eurHuf: number;
};

function rate(xml: string, currency: string): number | null {
  const m = new RegExp(`<Rate\\s+currency="${currency}"([^>]*)>([^<]*)</Rate>`).exec(xml);
  if (!m) return null;
  const value = Number((m[2] ?? '').trim());
  const mult = /multiplier="(\d+)"/.exec(m[1] ?? '');
  const multiplier = mult ? Number(mult[1]) : 1;
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(multiplier) || multiplier <= 0)
    return null;
  return value / multiplier;
}

/** The rates, or null when the document is not a usable BNR file (never throws). */
export function parseBnrXml(xml: string): BnrRates | null {
  const date = /<Cube\s+date="(\d{4}-\d{2}-\d{2})"/.exec(xml)?.[1];
  if (!date) return null;
  const eurRon = rate(xml, 'EUR');
  const hufRon = rate(xml, 'HUF');
  if (eurRon === null || hufRon === null) return null;
  // sanity bounds: an obviously wrong file must never reprice the shop
  if (eurRon < 1 || eurRon > 20 || hufRon < 0.001 || hufRon > 0.1) return null;
  return { date, eurRon, hufRon, eurHuf: eurRon / hufRon };
}
