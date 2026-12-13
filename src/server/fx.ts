import { parseBnrXml, type BnrRates } from '@/domain/bnr';
import { prisma } from '@/server/db';

export const BNR_URL = 'https://www.bnr.ro/nbrfxrates.xml';

type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export type FxResult =
  { ok: true; rates: BnrRates } | { ok: false; reason: 'unavailable' | 'invalid_file' };

const dayDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** Stores the three reference pairs for the given day (idempotent per day and source). */
export async function storeRates(
  day: string,
  rates: { hufRon: number; eurRon: number; eurHuf: number },
  source: 'bnr' | 'manual',
): Promise<void> {
  const date = dayDate(day);
  for (const [pair, rate] of [
    ['HUF_RON', rates.hufRon],
    ['EUR_RON', rates.eurRon],
    ['EUR_HUF', rates.eurHuf],
  ] as const) {
    await prisma.exchangeRate.upsert({
      where: { date_pair_source: { date, pair, source } },
      create: { date, pair, rate, source },
      update: { rate },
    });
  }
}

/**
 * Downloads the BNR daily rates through the given fetch (the real one by default; tests pass a fake)
 * and stores them. A broken or unreachable file changes nothing: the previous rate stays in use.
 */
export async function refreshBnrRates(
  fetchImpl: FetchLike = fetch as FetchLike,
): Promise<FxResult> {
  let xml: string;
  try {
    const res = await fetchImpl(BNR_URL, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return { ok: false, reason: 'unavailable' };
    xml = await res.text();
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
  const rates = parseBnrXml(xml);
  if (!rates) return { ok: false, reason: 'invalid_file' };
  await storeRates(rates.date, rates, 'bnr');
  return { ok: true, rates };
}

export type LatestRates = {
  hufRon: { rate: number; date: Date; source: string } | null;
  eurRon: { rate: number; date: Date; source: string } | null;
};

/** The newest stored rate per pair, optionally from one source only. */
export async function latestRates(source?: 'bnr' | 'manual'): Promise<LatestRates> {
  const find = (pair: string) =>
    prisma.exchangeRate.findFirst({
      where: { pair, ...(source ? { source } : {}) },
      orderBy: { date: 'desc' },
    });
  const [huf, eur] = await Promise.all([find('HUF_RON'), find('EUR_RON')]);
  const pick = (r: typeof huf) => (r ? { rate: r.rate, date: r.date, source: r.source } : null);
  return { hufRon: pick(huf), eurRon: pick(eur) };
}
