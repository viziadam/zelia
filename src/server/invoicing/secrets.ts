import { decryptSecret, encryptSecret } from '@/server/crypto';

/** The only secret of the invoicing connection: the provider's API key (sealed, write-only in the admin). */
export type InvoicingSecrets = { apiKey?: string };

export const sealInvoicingSecrets = (s: InvoicingSecrets): string =>
  encryptSecret(JSON.stringify(s));

export function openInvoicingSecrets(sealed: string | null | undefined): InvoicingSecrets {
  if (!sealed) return {};
  try {
    const raw = JSON.parse(decryptSecret(sealed)) as Record<string, unknown>;
    return typeof raw.apiKey === 'string' && raw.apiKey ? { apiKey: raw.apiKey } : {};
  } catch {
    return {};
  }
}
