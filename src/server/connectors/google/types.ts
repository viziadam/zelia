import type { GoogleTokens } from '@/domain/growth/google';

export type GoogleErrorCode = 'invalid_grant' | 'auth' | 'quota' | 'network' | 'http';

export class GoogleApiError extends Error {
  constructor(
    readonly code: GoogleErrorCode,
    readonly status = 0,
  ) {
    super(`google:${code}${status ? `:${status}` : ''}`);
  }
}

export type GoogleClient = { clientId: string; clientSecret: string };

/** What the Google connection needs from Google. Real implementation, mock and fixtures behind one interface. */
export interface GoogleApi {
  readonly id: 'google' | 'mock';
  /** Where the owner is sent to grant access. */
  authUrl(a: {
    client: GoogleClient;
    redirectUri: string;
    state: string;
    /** Defaults to the required read-only scopes. */
    scopes?: readonly string[];
  }): string;
  exchangeCode(a: {
    client: GoogleClient;
    code: string;
    redirectUri: string;
  }): Promise<GoogleTokens>;
  /** A refresh response carries no new refresh token. */
  refresh(a: { client: GoogleClient; refreshToken: string }): Promise<GoogleTokens>;
  revoke(token: string): Promise<void>;
  userEmail(accessToken: string): Promise<string | null>;
  listSites(accessToken: string): Promise<string[]>;
  listGa4Properties(accessToken: string): Promise<{ id: string; name: string }[]>;
  listMerchantAccounts(accessToken: string): Promise<{ id: string; name: string }[]>;
}
