import { decryptSecret, encryptSecret } from '@/server/crypto';

/** The feed address (it may carry a token) and an optional header. */
export type FeedCredentials = { url: string; headerName: string; headerValue: string };
/** Shoprenter API client created by the supplier, and the key that protects our webhook address. */
export type ShoprenterCredentials = {
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
};
export type SupplierSecrets = { feed?: FeedCredentials; shoprenter?: ShoprenterCredentials };

export const sealSupplierSecrets = (s: SupplierSecrets): string => encryptSecret(JSON.stringify(s));

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/**
 * Opens the one encrypted blob of the supplier connection. The first (S3.1) version stored the feed
 * credentials directly, so an object with a top-level `url` is read as the feed part.
 */
export function openSupplierSecrets(sealed: string | null | undefined): SupplierSecrets {
  if (!sealed) return {};
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
  } catch {
    return {};
  }
  const out: SupplierSecrets = {};
  const feed = (typeof raw.feed === 'object' && raw.feed ? raw.feed : raw) as Record<
    string,
    unknown
  >;
  if (str(feed.url))
    out.feed = {
      url: str(feed.url),
      headerName: str(feed.headerName),
      headerValue: str(feed.headerValue),
    };
  const sr = raw.shoprenter as Record<string, unknown> | undefined;
  if (sr && str(sr.clientId) && str(sr.clientSecret))
    out.shoprenter = {
      clientId: str(sr.clientId),
      clientSecret: str(sr.clientSecret),
      webhookSecret: str(sr.webhookSecret),
    };
  return out;
}
