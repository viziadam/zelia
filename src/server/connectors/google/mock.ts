import { REQUIRED_SCOPES } from '@/domain/growth/google';
import { GoogleApiError, type GoogleApi } from './types';

export const MOCK_GOOGLE_FIXTURE = {
  email: 'owner@example.test',
  sites: ['sc-domain:zellia.ro', 'https://www.zellia.ro/'],
  ga4: [{ id: '123456789', name: 'zellia.ro (GA4)' }],
  merchant: [{ id: '555000111', name: 'Zellia Merchant' }],
};

/**
 * A stand-in for Google for tests and development (S6.1): the "consent screen" is skipped, the redirect goes
 * straight back with a fixed code, and the lists are fixtures. A code other than `mock-code` or a refresh
 * token other than `mock-refresh-token` fails like Google's `invalid_grant`.
 */
export function createMockGoogleApi(now: () => number = Date.now): GoogleApi {
  const tokens = (withRefresh: boolean) => ({
    accessToken: `mock-access-${now()}`,
    expiresAt: now() + 3600_000,
    refreshToken: withRefresh ? 'mock-refresh-token' : null,
    scopes: [...REQUIRED_SCOPES],
  });
  return {
    id: 'mock',
    authUrl: ({ state }) =>
      `/api/google/callback?code=mock-code&state=${encodeURIComponent(state)}`,
    async exchangeCode({ code }) {
      if (code !== 'mock-code') throw new GoogleApiError('invalid_grant', 400);
      return tokens(true);
    },
    async refresh({ refreshToken }) {
      if (refreshToken !== 'mock-refresh-token') throw new GoogleApiError('invalid_grant', 400);
      return tokens(false);
    },
    async revoke() {},
    async userEmail() {
      return MOCK_GOOGLE_FIXTURE.email;
    },
    async listSites() {
      return [...MOCK_GOOGLE_FIXTURE.sites];
    },
    async listGa4Properties() {
      return [...MOCK_GOOGLE_FIXTURE.ga4];
    },
    async listMerchantAccounts() {
      return [...MOCK_GOOGLE_FIXTURE.merchant];
    },
  };
}
